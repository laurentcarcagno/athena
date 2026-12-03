import { useCallback, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type DragMoveEvent,
  type KeyboardCoordinateGetter,
} from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import {
  AriaLink,
  Button,
  Counter,
  EmptyState,
  ErrorState,
  Icon,
  MenuButton,
  Modal,
  Skeleton,
  TabPanel,
  TextField,
  ViewBar,
  type MenuEntry,
} from '@athena/ui-v2';
import { ApiError, useStreamEvent } from '@athena/web-core';
import { useT } from '../i18n';
import { notify } from '../shell/toasts';
import { useSavedSearches } from '../search/use-search';
import { searchWithParam } from '../tracker/tracker-model';
import { useHomeRedirect } from '../work/use-work';
import { WorkSections } from '../work/WorkSections';
import { WidgetBody } from './WidgetContent';
import {
  catalogWidgetOf,
  flowOrder,
  GRID_COLUMNS,
  MAX_TABS,
  newWidgetId,
  placeAt,
  placeNew,
  resizeTo,
  savedSearchWidgetOf,
  searchWithTab,
  SIZE_COLUMNS,
  sourceOf,
  tabOf,
  widgetTitleOf,
  WIDGET_SIZES,
  withBoxes,
  type CatalogEntry,
  type DashboardScope,
  type Placed,
  type WidgetSize,
} from './dashboard-model';
import {
  useCatalog,
  useDashboardLayout,
  useDashboardTabs,
  useDashboardWrites,
} from './use-dashboard';
import { ProposedTemplatesDialog } from './ProposedTemplatesDialog';
import { PluginCards } from '../plugins/PluginCards';
import { tabAfterApply } from './proposed-model';
import './dashboard.css';

/** Genres posés depuis leur propre commande (recherche enregistrée, graphique) plutôt que depuis la liste des genres. */
const SPECIAL_KINDS: ReadonlySet<string> = new Set(['search', 'chart']);

const messageOf = (error: unknown): string =>
  error instanceof ApiError
    ? error.readable
    : error instanceof Error
      ? error.message
      : String(error);

/**
 * Le moteur de tableaux de bord (L35) : une grille de 12 colonnes à lignes de `dashboard.row`, un classeur d'onglets
 * (`?tab=`, 8 onglets nommés au plus par portée, l'onglet principal s'omet dans l'adresse), et le mode « Organiser » :
 * glisser-déposer (`dnd-kit`, D-42 : souris sur toute la carte, clavier sur la poignée), largeur dans le menu de la
 * carte, ajout depuis le catalogue du rôle et les recherches enregistrées, retrait. L'enregistrement est un `PUT`
 * explicite ; « Rétablir » revient à la disposition par défaut (`DELETE`, avec confirmation). Chaque carte mène à sa
 * recherche source (lien obligatoire, prompt § 3.3 et § 11).
 *
 * Le contenu des cartes est rendu par `WidgetContent` (L36 : liste, graphique, activité, mentions ; L37 : le reste du
 * catalogue). La portée vient de l'appelant (`scope`) : Mon travail (`/`), Vue d'ensemble (`/p/:p`), Avancement et
 * Portefeuille à leurs lots.
 */
export function DashboardBoard({ scope }: { scope: DashboardScope }) {
  const t = useT();
  const D = t.dashboard;
  const { search, pathname } = useLocation();
  const navigate = useNavigate();
  const tab = tabOf(search) ?? '';
  const tabKey = tab === '' ? 'main' : tab;

  const { state, reload, adopt } = useDashboardLayout(scope, tab);
  const { tabs, reload: reloadTabs } = useDashboardTabs(scope);
  const writes = useDashboardWrites();

  const [draft, setDraft] = useState<Placed[] | null>(null);
  const editing = draft !== null;
  const { catalog } = useCatalog(editing);
  const { saved } = useSavedSearches(editing);

  // — onglets —
  const [tabForm, setTabForm] = useState<{ mode: 'create' | 'rename'; value: string } | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const [proposedOpen, setProposedOpen] = useState(false);

  const namedCount = tabs.filter((x) => x.id !== '').length;
  const currentTab = tabs.find((x) => x.id === tab) ?? { id: tab, title: null };
  const tabName = (x: { id: string; title: string | null }): string => x.title ?? D.tabs.main;

  const goTab = useCallback(
    (id: string) => {
      // Un onglet-lien qui clique peut aussi déclencher `onSelectionChange` avec la clé courante : sans effet.
      if (id === tabKey) return;
      navigate({ pathname, search: searchWithTab(search, id === 'main' ? null : id) });
    },
    [navigate, pathname, search, tabKey],
  );
  const submitTab = async () => {
    if (!tabForm) return;
    const title = tabForm.value.trim();
    if (!title) return;
    setPending(true);
    setFailure(null);
    try {
      if (tabForm.mode === 'create') {
        const made = await writes.createTab(scope, title);
        reloadTabs();
        notify({ message: D.tabDialog.created(tabName(made)) });
        goTab(made.id || 'main');
      } else {
        const done = await writes.renameTab(scope, tab, title);
        reloadTabs();
        notify({ message: D.tabDialog.renamed(tabName(done)) });
      }
      setTabForm(null);
    } catch (error) {
      setFailure(D.tabDialog.failed(messageOf(error)));
    } finally {
      setPending(false);
    }
  };
  const submitDeleteTab = async () => {
    setPending(true);
    setFailure(null);
    try {
      await writes.deleteTab(scope, tab);
      setDeleteOpen(false);
      reloadTabs();
      notify({ message: D.tabDialog.deleted(tabName(currentTab)) });
      goTab('main');
    } catch (error) {
      setFailure(D.tabDialog.failed(messageOf(error)));
    } finally {
      setPending(false);
    }
  };

  // — disposition —
  const shown: Placed[] =
    draft ?? (state.status === 'ready' ? (withBoxes(state.layout.widgets) as Placed[]) : []);
  const shownRef = useRef(shown);
  shownRef.current = shown;
  const startEdit = () => setDraft(shown);
  const cancelEdit = () => setDraft(null);
  const [saving, setSaving] = useState(false);
  const unchanged =
    draft !== null &&
    state.status === 'ready' &&
    JSON.stringify(withBoxes(state.layout.widgets)) === JSON.stringify(draft);
  const save = async () => {
    if (!draft || saving) return;
    setSaving(true);
    try {
      const savedLayout = await writes.save(scope, tab, draft);
      adopt(savedLayout);
      setDraft(null);
      notify({ message: D.saved });
    } catch (error) {
      notify({ message: D.saveFailed(messageOf(error)) });
    } finally {
      setSaving(false);
    }
  };
  const submitReset = async () => {
    setPending(true);
    try {
      await writes.reset(scope, tab);
      setResetOpen(false);
      setDraft(null);
      reload();
      notify({ message: D.resetDone });
    } catch (error) {
      notify({ message: D.resetFailed(messageOf(error)) });
    } finally {
      setPending(false);
    }
  };

  // — ajout depuis le catalogue ou une recherche enregistrée —
  const labels = useMemo(() => ({ kinds: D.kinds, defaults: D.defaults }), [D.kinds, D.defaults]);
  const addEntry = (entry: CatalogEntry) => {
    const widget = catalogWidgetOf(entry, scope, newWidgetId(entry.kind));
    setDraft(placeNew(shown, widget));
    notify({ message: D.catalog.added(widgetTitleOf(widget, labels)) });
  };
  const addSaved = (s: { id: string; name: string; query: string; projects: string[] }) => {
    const widget = savedSearchWidgetOf(s, scope, newWidgetId(`v-${s.id.slice(0, 8)}`));
    setDraft(placeNew(shown, widget));
    notify({ message: D.catalog.added(widgetTitleOf(widget, labels)) });
  };
  const removeWidget = (id: string) => setDraft(shown.filter((w) => w.id !== id));
  const widthMenuOf = (w: Placed): MenuEntry[] => [
    {
      type: 'section',
      id: 'width',
      label: `${D.catalog.width} — ${D.catalog.widths[w.size ?? 'M']}`,
      items: WIDGET_SIZES.map((size) => ({ id: `w:${size}`, label: D.catalog.widths[size] })),
    },
    { type: 'separator' },
    { id: 'remove', label: D.catalog.remove(widgetTitleOf(w, labels)), tone: 'danger' as const },
  ];

  // — glisser-déposer (dnd-kit) : souris sur toute la carte, clavier sur la poignée —
  const gridRef = useRef<HTMLDivElement | null>(null);
  const [preview, setPreview] = useState<{ id: string; x: number; y: number } | null>(null);
  const previewRef = useRef(preview);
  previewRef.current = preview;

  /** Métriques de la grille : bords des colonnes et des lignes lus dans le style calculé. */
  const metrics = () => {
    const el = gridRef.current;
    if (!el) return null;
    const style = window.getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    const cols = style.gridTemplateColumns
      .split(' ')
      .map((v) => Number.parseFloat(v))
      .filter((n) => n > 0);
    const rows = style.gridTemplateRows
      .split(' ')
      .map((v) => Number.parseFloat(v))
      .filter((n) => n > 0);
    const gapX = Number.parseFloat(style.columnGap) || 0;
    const gapY = Number.parseFloat(style.rowGap) || 0;
    if (cols.length === 0 || rows.length === 0) return null;
    const colStarts = cols.map(
      (_, i) => rect.left + cols.slice(0, i).reduce((a, b) => a + b, 0) + gapX * i,
    );
    const rowStarts = rows.map(
      (_, i) => rect.top + rows.slice(0, i).reduce((a, b) => a + b, 0) + gapY * i,
    );
    return { rect, cols, rows, gapX, gapY, colStarts, rowStarts };
  };
  /** La case (colonne, ligne) sous un point, bornée à la grille. */
  const cellAt = (x: number, y: number): { x: number; y: number } | null => {
    const m = metrics();
    if (!m) return null;
    let cx = 0;
    for (let i = 0; i < m.colStarts.length; i++) if (x >= m.colStarts[i]! - 0.5) cx = i;
    let cy = 0;
    for (let i = 0; i < m.rowStarts.length; i++) if (y >= m.rowStarts[i]! - 0.5) cy = i;
    return { x: Math.min(cx, GRID_COLUMNS - 1), y: Math.max(0, cy) };
  };
  /** La case visée par une carte, en la gardant dans la grille. */
  const targetOf = (id: string, cell: { x: number; y: number }) => {
    const w = shownRef.current.find((c) => c.id === id);
    if (!w) return cell;
    return { x: Math.max(0, Math.min(GRID_COLUMNS - w.w, cell.x)), y: Math.max(0, cell.y) };
  };
  // Au clavier, une flèche déplace le point de collision d'exactement une case de la grille du DOM.
  const keyboardCells = useMemo<KeyboardCoordinateGetter>(
    () =>
      (event, { currentCoordinates }) => {
        const m = metrics();
        if (!m) return undefined;
        const colStep = m.cols[0]! + m.gapX;
        const rowStep = m.rows[0]! + m.gapY;
        switch (event.code) {
          case 'ArrowRight':
            return { x: currentCoordinates.x + colStep, y: currentCoordinates.y };
          case 'ArrowLeft':
            return { x: currentCoordinates.x - colStep, y: currentCoordinates.y };
          case 'ArrowDown':
            return { x: currentCoordinates.x, y: currentCoordinates.y + rowStep };
          case 'ArrowUp':
            return { x: currentCoordinates.x, y: currentCoordinates.y - rowStep };
          default:
            return undefined;
        }
      },
    [],
  );
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: keyboardCells }),
  );
  const announcements = useMemo<Announcements>(
    () => ({
      onDragStart: ({ active }) => {
        const w = shownRef.current.find((c) => c.id === String(active.id));
        return w ? D.dnd.lift(widgetTitleOf(w, labels)) : '';
      },
      onDragOver: () => {
        const p = previewRef.current;
        if (!p) return '';
        const w = shownRef.current.find((c) => c.id === p.id);
        return w ? D.dnd.at(widgetTitleOf(w, labels), p.x + 1, p.y + 1) : '';
      },
      onDragEnd: ({ over }) => {
        const p = previewRef.current;
        if (!p) return '';
        const w = shownRef.current.find((c) => c.id === p.id);
        if (!w) return '';
        return over && over.id === 'grid'
          ? D.dnd.drop(widgetTitleOf(w, labels), p.x + 1, p.y + 1)
          : D.dnd.dropNone(widgetTitleOf(w, labels));
      },
      onDragCancel: ({ active }) => {
        const w = shownRef.current.find((c) => c.id === String(active.id));
        return w ? D.dnd.cancel(widgetTitleOf(w, labels)) : '';
      },
    }),
    [D.dnd, labels],
  );
  const onDragMove = useCallback((event: DragMoveEvent) => {
    const rect = event.active.rect.current.translated;
    if (!rect) return;
    const cell = cellAt(rect.left, rect.top);
    if (!cell) return;
    const target = targetOf(String(event.active.id), cell);
    setPreview((p) =>
      p && p.id === String(event.active.id) && p.x === target.x && p.y === target.y
        ? p
        : { id: String(event.active.id), ...target },
    );
  }, []);
  const onDragEnd = useCallback((event: DragEndEvent) => {
    const id = String(event.active.id);
    const rect = event.active.rect.current.translated;
    const cell = rect ? cellAt(rect.left, rect.top) : null;
    const target = cell
      ? targetOf(id, cell)
      : previewRef.current?.id === id
        ? previewRef.current
        : null;
    const overGrid = !!event.over && event.over.id === 'grid';
    setPreview(null);
    if (target && overGrid) setDraft(placeAt(shownRef.current, id, target.x, target.y));
  }, []);

  const viewItems = useMemo(
    () =>
      tabs.map((x) => ({
        id: x.id === '' ? 'main' : x.id,
        label: tabName(x),
        href: `${pathname}${searchWithTab(search, x.id === '' ? null : x.id)}`,
      })),
    // `D` : le libellé de l'onglet principal suit la langue, qui peut arriver après la lecture des onglets
    [tabs, pathname, search, D],
  );

  // — rendus —
  /** Ouvre le tiroir du ticket sur la page courante (`?ticket=<clé>`), en gardant l'adresse. */
  const linkFor = useCallback(
    (key: string) => `${pathname}${searchWithParam(search, 'ticket', key)}`,
    [pathname, search],
  );
  // Annonce polie (role="status") quand le flux repart (`resync`) : le tableau de bord est rechargé (comme la liste du
  // tracker, L30). Les changements de ticket sont annoncés carte par carte (contenu de la carte, `WidgetContent`).
  const [liveNote, setLiveNote] = useState('');
  useStreamEvent(
    'resync',
    useCallback(() => setLiveNote(D.liveUpdated), [D.liveUpdated]),
  );

  // Le total d'une carte remonte dans son en-tête (« Mes tickets 9 », maquette MonTravail) quand son genre en a un.
  const [counts, setCounts] = useState<Record<string, number | null>>({});
  const countOf = useCallback(
    (id: string) => (n: number | null) => setCounts((c) => (c[id] === n ? c : { ...c, [id]: n })),
    [],
  );
  const bodyOf = (w: Placed) => (
    <WidgetBody widget={w} scope={scope} linkFor={linkFor} onCount={countOf(w.id)} />
  );

  const grid = editing ? (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      accessibility={{ announcements, screenReaderInstructions: { draggable: D.dnd.instructions } }}
      onDragMove={onDragMove}
      onDragEnd={onDragEnd}
      onDragCancel={() => setPreview(null)}
    >
      <EditGrid
        widgets={shown}
        preview={preview}
        gridRef={gridRef}
        labels={labels}
        scope={scope}
        onWidth={(id, size) => setDraft(resizeTo(shown, id, SIZE_COLUMNS[size]))}
        onRemove={removeWidget}
        onMenu={widthMenuOf}
        bodyOf={bodyOf}
        counts={counts}
      />
    </DndContext>
  ) : (
    <div className="ath-dashboard__grid" ref={gridRef}>
      {flowOrder(shown).map((w) => (
        <CardShell
          key={w.id}
          widget={w}
          labels={labels}
          scope={scope}
          body={bodyOf(w)}
          count={counts[w.id] ?? null}
        />
      ))}
    </div>
  );

  return (
    <section className="ath-dashboard">
      <span role="status" className="ath-visually-hidden">
        {liveNote}
      </span>
      <div className="ath-dashboard__toolbar">
        {editing ? (
          <>
            <Button variant="ghost" size="sm" onPress={() => setResetOpen(true)}>
              {D.reset}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onPress={() => setTabForm({ mode: 'rename', value: currentTab.title ?? '' })}
            >
              {D.tabs.rename}
            </Button>
            {tab !== '' ? (
              <Button variant="ghost" size="sm" onPress={() => setDeleteOpen(true)}>
                {D.tabs.remove}
              </Button>
            ) : null}
            <Button variant="secondary" size="sm" onPress={cancelEdit}>
              {D.cancel}
            </Button>
            <Button
              variant="primary"
              size="sm"
              isPending={saving}
              isDisabled={unchanged}
              onPress={() => void save()}
            >
              {saving ? D.saving : D.save}
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" size="sm" onPress={() => setProposedOpen(true)}>
              {D.proposed.action}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              className="ath-dashboard__organize"
              onPress={startEdit}
            >
              {D.organize}
            </Button>
          </>
        )}
      </div>
      {editing ? <p className="ath-dashboard__hint">{D.organizeHint}</p> : null}
      <ProposedTemplatesDialog
        isOpen={proposedOpen}
        onOpenChange={setProposedOpen}
        scope={scope}
        namedTabs={namedCount}
        onApplied={(result) => {
          reloadTabs();
          reload();
          const next = tabAfterApply(result);
          navigate({ pathname, search: searchWithTab(search, next === '' ? null : next) });
        }}
      />

      <ViewBar
        label={D.tabs.label}
        views={viewItems}
        selectedKey={tabKey}
        onSelectionChange={goTab}
        addLabel={D.tabs.add}
        addName={D.tabs.add}
        {...(namedCount >= MAX_TABS
          ? {}
          : { onAdd: () => setTabForm({ mode: 'create', value: '' }) })}
      >
        {[
          ...viewItems,
          ...(viewItems.some((i) => i.id === tabKey)
            ? []
            : [{ id: tabKey, label: tabName(currentTab), href: '' }]),
        ].map((item) => (
          <TabPanel key={item.id} id={item.id}>
            {item.id !== tabKey ? null : state.status === 'loading' ? (
              <Skeleton label={D.loading} lines={6} />
            ) : state.status === 'error' ? (
              <ErrorState
                title={D.loadError.title}
                retry={{ label: D.loadError.retry, onPress: reload }}
                headingLevel={2}
              />
            ) : shown.length === 0 && !editing ? (
              <EmptyState
                icon="board"
                title={D.empty}
                action={{ label: D.emptyAction, onPress: startEdit }}
                headingLevel={2}
                compact
              />
            ) : (
              <div className="ath-dashboard__body">
                {grid}
                {editing ? (
                  <aside className="ath-dashboard__catalog" aria-label={D.catalog.label}>
                    <h2 className="ath-dashboard__catalog-title">{D.catalog.label}</h2>
                    <p className="ath-dashboard__catalog-help">{D.catalog.help}</p>
                    <ul className="ath-dashboard__catalog-list">
                      {catalog
                        .filter((c) => !SPECIAL_KINDS.has(c.kind))
                        .map((c) => (
                          <li key={c.kind}>
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={D.catalog.add(D.kinds[c.kind] ?? c.kind)}
                              onPress={() => addEntry(c)}
                            >
                              {D.kinds[c.kind] ?? c.kind}
                            </Button>
                          </li>
                        ))}
                    </ul>
                    {saved.length > 0 ? (
                      <>
                        <h3 className="ath-dashboard__catalog-sub">{D.catalog.saved}</h3>
                        <ul className="ath-dashboard__catalog-list">
                          {saved.map((s) => (
                            <li key={s.id}>
                              <Button
                                variant="ghost"
                                size="sm"
                                aria-label={D.catalog.add(s.name)}
                                onPress={() => addSaved(s)}
                              >
                                {s.name}
                              </Button>
                            </li>
                          ))}
                        </ul>
                      </>
                    ) : null}
                  </aside>
                ) : null}
              </div>
            )}
          </TabPanel>
        ))}
      </ViewBar>

      {/* — fenêtres — */}
      <Modal
        isOpen={tabForm !== null}
        onOpenChange={(open) => {
          if (!open) setTabForm(null);
          setFailure(null);
        }}
        size="sm"
        title={tabForm?.mode === 'create' ? D.tabDialog.createTitle : D.tabDialog.renameTitle}
        {...(tabForm?.mode === 'create' && namedCount >= MAX_TABS
          ? { description: D.tabs.maxReached(MAX_TABS) }
          : {})}
        closeLabel={D.tabDialog.cancel}
        footer={(close) => (
          <>
            <Button variant="secondary" onPress={close}>
              {D.tabDialog.cancel}
            </Button>
            <Button
              variant="primary"
              isPending={pending}
              isDisabled={
                tabForm === null ||
                tabForm.value.trim() === '' ||
                (tabForm.mode === 'create' && namedCount >= MAX_TABS)
              }
              onPress={() => void submitTab()}
            >
              {tabForm?.mode === 'create' ? D.tabDialog.create : D.tabDialog.renameDo}
            </Button>
          </>
        )}
      >
        <div className="ath-dashboard__form">
          <TextField
            label={D.tabDialog.name}
            value={tabForm?.value ?? ''}
            maxLength={60}
            autoFocus
            onChange={(value) => setTabForm((f) => (f ? { ...f, value } : f))}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void submitTab();
              }
            }}
          />
          {failure ? (
            <p role="alert" className="ath-dashboard__failure">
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
        title={D.tabDialog.deleteTitle(tabName(currentTab))}
        description={D.tabDialog.deleteBody}
        closeLabel={D.tabDialog.cancel}
        footer={(close) => (
          <>
            <Button variant="secondary" onPress={close}>
              {D.tabDialog.cancel}
            </Button>
            <Button variant="danger" isPending={pending} onPress={() => void submitDeleteTab()}>
              {D.tabDialog.delete}
            </Button>
          </>
        )}
      >
        {failure ? (
          <p role="alert" className="ath-dashboard__failure">
            {failure}
          </p>
        ) : null}
      </Modal>

      <Modal
        isOpen={resetOpen}
        onOpenChange={setResetOpen}
        role="alertdialog"
        size="sm"
        title={D.resetTitle}
        description={D.resetBody}
        closeLabel={D.tabDialog.cancel}
        footer={(close) => (
          <>
            <Button variant="secondary" onPress={close}>
              {D.tabDialog.cancel}
            </Button>
            <Button variant="primary" isPending={pending} onPress={() => void submitReset()}>
              {D.resetConfirm}
            </Button>
          </>
        )}
      >
        <span />
      </Modal>
    </section>
  );
}

/** La carte posée sur la grille : titre, lien source obligatoire (prompt § 3.3 et § 11), contenu. Exportée pour l'aperçu en lecture seule de l'administration (L40, `PreviewBoard`). */
export function CardShell({
  widget,
  labels,
  scope,
  body,
  count,
  className,
  dragTransform,
  innerRef,
  dragListeners,
  children,
}: {
  widget: Placed;
  labels: { kinds: Record<string, string>; defaults: Record<string, string> };
  scope: DashboardScope;
  body: ReactNode;
  /** Total de la carte, posé à côté du titre quand le genre en produit un (« Mes tickets 9 »). */
  count?: number | null;
  className?: string | undefined;
  /** Transform du glisser en cours, posé en `--dnd-transform` (comme la carte du board). */
  dragTransform?: string | undefined;
  innerRef?: ((node: HTMLElement | null) => void) | undefined;
  dragListeners?: Record<string, unknown> | undefined;
  children?: ReactNode;
}) {
  const t = useT();
  const D = t.dashboard;
  const title = widgetTitleOf(widget, labels);
  const source = sourceOf(widget, scope);
  const sourceLabel = source.kind === 'seeAll' ? D.source.seeAll : D.source.open;
  const linkId = `dash-link-${widget.id}`;
  const textId = `dash-link-text-${widget.id}`;
  return (
    <section
      ref={innerRef}
      {...dragListeners}
      role="group"
      aria-labelledby={`dash-title-${widget.id}`}
      className={`ath-card ath-dashboard__card${className ? ` ${className}` : ''}`}
      style={
        {
          '--card-x': widget.x,
          '--card-y': widget.y,
          '--card-span': widget.w,
          '--card-rows': widget.h,
          '--dnd-transform': dragTransform ?? undefined,
        } as CSSProperties
      }
    >
      <div className="ath-card__header">
        <h2 className="ath-card__title" id={`dash-title-${widget.id}`}>
          {title}
        </h2>
        {count !== null && count !== undefined ? (
          <Counter
            className="ath-card__count"
            tone="quiet"
            value={count}
            label={D.card.count(count)}
          />
        ) : null}
        <AriaLink
          className="ath-card__link"
          href={source.href}
          id={linkId}
          aria-labelledby={`${linkId} ${textId}`}
        >
          <span id={textId}>{sourceLabel}</span>
          <Icon name="arrow-right" size="sm" aria-hidden="true" />
        </AriaLink>
        {children}
      </div>
      <div className="ath-card__body">{body}</div>
    </section>
  );
}

/** La grille en édition : cartes déplaçables (dnd-kit), aperçu de la case visée, catalogue à côté. */
function EditGrid({
  widgets,
  preview,
  gridRef,
  labels,
  scope,
  onWidth,
  onRemove,
  onMenu,
  bodyOf,
  counts,
}: {
  widgets: Placed[];
  preview: { id: string; x: number; y: number } | null;
  gridRef: React.MutableRefObject<HTMLDivElement | null>;
  labels: { kinds: Record<string, string>; defaults: Record<string, string> };
  scope: DashboardScope;
  onWidth: (id: string, size: WidgetSize) => void;
  onRemove: (id: string) => void;
  onMenu: (w: Placed) => MenuEntry[];
  bodyOf: (w: Placed) => ReactNode;
  counts: Record<string, number | null>;
}) {
  const { setNodeRef } = useDroppable({ id: 'grid' });
  return (
    <div
      className="ath-dashboard__grid ath-dashboard__grid--editing"
      ref={(node) => {
        gridRef.current = node;
        setNodeRef(node);
      }}
    >
      {flowOrder(widgets).map((w) => (
        <EditCard
          key={w.id}
          widget={w}
          labels={labels}
          scope={scope}
          count={counts[w.id] ?? null}
          menu={onMenu(w)}
          onAction={(action) => {
            if (action.startsWith('w:')) onWidth(w.id, action.slice(2) as WidgetSize);
            else if (action === 'remove') onRemove(w.id);
          }}
          body={bodyOf(w)}
        />
      ))}
      {preview ? (
        <div
          className="ath-dashboard__drop"
          aria-hidden="true"
          style={{ '--card-x': preview.x, '--card-y': preview.y } as CSSProperties}
        />
      ) : null}
    </div>
  );
}

/** Une carte en édition : déplaçable à la souris sur toute la carte, au clavier sur la poignée nommée. */
function EditCard({
  widget,
  labels,
  scope,
  menu,
  onAction,
  body,
  count,
}: {
  widget: Placed;
  labels: { kinds: Record<string, string>; defaults: Record<string, string> };
  scope: DashboardScope;
  menu: MenuEntry[];
  onAction: (id: string) => void;
  body: ReactNode;
  count: number | null;
}) {
  const t = useT();
  const D = t.dashboard;
  const title = widgetTitleOf(widget, labels);
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: widget.id,
    data: { id: widget.id },
  });
  return (
    <CardShell
      widget={widget}
      labels={labels}
      scope={scope}
      body={body}
      count={count}
      innerRef={setNodeRef}
      dragListeners={listeners as Record<string, unknown>}
      className={isDragging ? 'ath-dashboard__card--dragging' : undefined}
      dragTransform={transform ? CSS.Transform.toString(transform) : undefined}
    >
      <button
        type="button"
        className="ath-dashboard__handle"
        aria-label={D.catalog.handle(title)}
        title={D.catalog.handle(title)}
        {...attributes}
        {...listeners}
      >
        <Icon name="grip" size="sm" aria-hidden="true" />
      </button>
      <MenuButton
        iconOnly
        icon="more"
        variant="ghost"
        size="sm"
        className="ath-dashboard__menu"
        label={D.catalog.menu(title)}
        menuLabel={D.catalog.menu(title)}
        items={menu}
        onAction={onAction}
      />
    </CardShell>
  );
}

/**
 * Écran Mon travail (`/`) : le moteur de tableaux de bord, portée personnelle (maquette MonTravail), et les sections fixes
 * de la planche que le moteur ne rend pas (L38) : feuille de temps hebdomadaire et liens suspects qui me concernent, sous la
 * grille. L'arrivée sur `/` depuis l'extérieur suit la préférence « accueil » (`useHomeRedirect`, `urls.md` « Accueil »).
 */
export function WorkScreen() {
  const t = useT();
  useHomeRedirect();
  return (
    <div className="ath-page ath-dashboard-page">
      <h1 className="ath-page__title">{t.shell.screens.work}</h1>
      <DashboardBoard scope={{}} />
      <PluginCards />
      <WorkSections />
    </div>
  );
}

/** Écran Vue d'ensemble du projet (`/p/:p`) : livré par le lot L41 (`../overview/OverviewScreen`), qui monte ce moteur en dessous de ses sections. */
