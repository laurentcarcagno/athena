import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Button,
  EmptyState,
  ErrorState,
  Gauge,
  KeyChip,
  MarkdownView,
  MenuButton,
  Skeleton,
  StatePill,
  StatusPill,
  TextField,
  type MenuEntry,
  type StatusTone,
} from '@athena/ui-v2';
import { ApiError, api, useProjectManager } from '@athena/web-core';
import { useLocale, useT } from '../i18n';
import { useSession } from '../session/session';
import { searchWith } from '../shell/drawer/ticket-param';
import { useTicketSequence } from '../shell/drawer/sequence';
import { notify } from '../shell/toasts';
import { formatDay } from '../ticket/format';
import {
  assignBodyOf,
  defaultReleaseOf,
  notesFileName,
  progressPercentOf,
  RELEASE_STATE_PILL,
  releaseStateOf,
  roadmapGeometry,
  todayIso,
  type ReleaseView,
} from './planning-model';
import { useReleaseItems, useReleaseNotes, useRoadmap } from './use-versions';
import { CreateReleaseDialog, PublishReleaseDialog } from './ReleaseDialogs';

const enc = encodeURIComponent;

/** Erreur lisible d'une écriture : le message serveur s'il est nommé, sinon l'exception. */
const readableOf = (error: unknown): string =>
  error instanceof ApiError
    ? error.readable
    : error instanceof Error
      ? error.message
      : String(error);

/**
 * Vue Versions du planning (`/p/:p/planning?vue=versions`, lot L43, motif M-Temps) : la frise datée des versions
 * (`GET …/roadmap`, repère du jour, barres d'avancement tracées en SVG maison comme le burndown de L42), la liste
 * des versions, et le détail de la version sélectionnée (`?version=<id>`) : contenu (`GET …/releases/:id/items`),
 * ajout (`POST …/items { artifact }`, toute personne du projet) et retrait (`DELETE …/items/:key`, responsable du
 * projet) d'un ticket, publication (`POST …/releases/:id/publish`, responsable, avec aperçu des notes), et notes de
 * version (`GET …/releases/:id/notes`, rendues en Markdown, exportables). La vue se relit en direct (SSE).
 */
export function VersionsView({ project }: { project: string }) {
  const t = useT();
  const V = t.planning.versions;
  const roadmap = useRoadmap(project);

  if (roadmap.state.status === 'loading') return <Skeleton label={V.loading} lines={5} />;
  if (roadmap.state.status !== 'ready')
    return (
      <ErrorState
        title={V.loadError.title}
        retry={{ label: V.loadError.retry, onPress: roadmap.reload }}
        headingLevel={2}
      />
    );
  return (
    <VersionsReady
      key={project}
      project={project}
      releases={roadmap.state.value}
      reloadRoadmap={roadmap.reload}
    />
  );
}

/** La frise, la liste et le détail, une fois la roadmap lue. */
function VersionsReady({
  project,
  releases,
  reloadRoadmap,
}: {
  project: string;
  releases: ReleaseView[];
  reloadRoadmap: () => void;
}) {
  const t = useT();
  const V = t.planning.versions;
  const locale = useLocale();
  const navigate = useNavigate();
  const { search } = useLocation();
  const session = useSession();
  const canManage = useProjectManager(
    project,
    session.state.status === 'ready' ? session.state.session : undefined,
  );
  const [createOpen, setCreateOpen] = useState(false);

  // `useSearchParams` n'est pas importé : il tirerait dans le paquet d'entrée un chunk de react-router dont le
  // commentaire cite une adresse externe (check-dist). Le paramètre `version` se lit et se pose par l'adresse.
  const selectedId = new URLSearchParams(search).get('version');
  const selected = releases.find((r) => r.id === selectedId) ?? defaultReleaseOf(releases);

  const select = useCallback(
    (id: string) => {
      const next = new URLSearchParams(search);
      next.set('vue', 'versions');
      next.set('version', id);
      navigate({ search: `?${next.toString()}` }, { replace: true });
    },
    [search, navigate],
  );

  // — annonce polie quand la roadmap change en direct (SSE) —
  const [liveNote, setLiveNote] = useState('');
  const signature = useMemo(
    () =>
      releases.map((r) => `${r.id}:${r.state}:${r.items}:${r.doneItems}:${r.progress}`).join('|'),
    [releases],
  );
  const prevSignature = useRef<string | null>(null);
  useEffect(() => {
    if (prevSignature.current !== null && prevSignature.current !== signature)
      setLiveNote(V.liveUpdated);
    prevSignature.current = signature;
  }, [signature, V.liveUpdated]);

  const day = (iso: string) => formatDay(iso, locale);

  if (releases.length === 0)
    return (
      <>
        <div className="ath-planning__actions">
          {canManage ? (
            <Button variant="primary" size="sm" onPress={() => setCreateOpen(true)}>
              {V.create}
            </Button>
          ) : null}
        </div>
        <EmptyState
          icon="calendar"
          title={V.empty.title}
          message={V.empty.message}
          action={
            canManage
              ? { label: V.empty.createAction, onPress: () => setCreateOpen(true) }
              : { label: V.empty.overviewAction, href: `/p/${enc(project)}` }
          }
          headingLevel={2}
        />
        {createOpen ? (
          <CreateReleaseDialog
            project={project}
            open={createOpen}
            onClose={() => setCreateOpen(false)}
            onCreated={(id) => {
              reloadRoadmap();
              select(id);
            }}
          />
        ) : null}
        <span role="status" className="ath-visually-hidden">
          {liveNote}
        </span>
      </>
    );

  return (
    <>
      <div className="ath-planning__actions">
        {canManage ? (
          <Button variant="primary" size="sm" onPress={() => setCreateOpen(true)}>
            {V.create}
          </Button>
        ) : null}
      </div>

      <Frise
        releases={releases}
        selectedId={selected?.id ?? null}
        onSelect={select}
        day={day}
        today={todayIso()}
      />

      <section className="ath-planning__list" aria-label={V.list.label}>
        <ul className="ath-planning__release-list">
          {releases.map((release) => {
            const state = releaseStateOf(release.state);
            const isSelected = release.id === selected?.id;
            return (
              <li
                key={release.id}
                className={`ath-planning__release${isSelected ? ' ath-planning__release--selected' : ''}`}
              >
                <Button
                  variant="ghost"
                  size="sm"
                  className="ath-planning__release-open"
                  {...(isSelected ? { 'aria-current': 'true' as const } : {})}
                  onPress={() => select(release.id)}
                  aria-label={V.list.open(release.name)}
                >
                  {release.name}
                </Button>
                <StatePill state={RELEASE_STATE_PILL[state]} label={V.list.states[state]} />
                <span className="ath-planning__release-dates">
                  {V.list.dates(day(release.startsOn), day(release.endsOn))}
                </span>
                <Gauge
                  label={V.list.progress(progressPercentOf(release))}
                  value={progressPercentOf(release)}
                  valueText={`${progressPercentOf(release)} %`}
                  size="sm"
                  showLabel={false}
                  className="ath-planning__release-gauge"
                />
                <span className="ath-planning__release-counts">
                  {V.list.counts(
                    release.doneItems,
                    release.items,
                    release.donePoints,
                    release.totalPoints,
                  )}
                </span>
                {canManage && state === 'planned' ? (
                  <ReleasePublishMenu project={project} release={release} onDone={reloadRoadmap} />
                ) : null}
              </li>
            );
          })}
        </ul>
      </section>

      {selected ? (
        <ReleaseDetail
          key={selected.id}
          project={project}
          release={selected}
          canManage={canManage === true}
          reloadRoadmap={reloadRoadmap}
          day={day}
        />
      ) : null}

      {createOpen ? (
        <CreateReleaseDialog
          project={project}
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          onCreated={(id) => {
            reloadRoadmap();
            select(id);
          }}
        />
      ) : null}
      <span role="status" className="ath-visually-hidden">
        {liveNote}
      </span>
    </>
  );
}

/** Le menu « Publier… » d'une version planifiée, rendu pour le responsable du projet. */
function ReleasePublishMenu({
  project,
  release,
  onDone,
}: {
  project: string;
  release: ReleaseView;
  onDone: () => void;
}) {
  const t = useT();
  const V = t.planning.versions;
  const [open, setOpen] = useState(false);
  return (
    <>
      <MenuButton
        iconOnly
        icon="more"
        variant="ghost"
        size="sm"
        label={`${V.list.publish} ${release.name}`}
        menuLabel={`${V.list.publish} ${release.name}`}
        items={[{ id: 'publish', label: V.list.publish } satisfies MenuEntry]}
        onAction={() => setOpen(true)}
      />
      {open ? (
        <PublishReleaseDialog
          project={project}
          release={release}
          open={open}
          onClose={() => setOpen(false)}
          onPublished={onDone}
        />
      ) : null}
    </>
  );
}

// — La frise (SVG maison, repère du jour) ————————————————————————————————————————————————————————————————————————

const FRISE_WIDTH = 1000;
const FRISE_AXIS_H = 26;
const FRISE_ROW_H = 30;
const FRISE_BAR_H = 14;

/** La teinte de la pastille d'un ticket de version (la réponse ne porte pas la teinte du statut). */
const itemTone = (done: boolean): StatusTone => (done ? 'green' : 'blue');

/** La frise des versions : axe des mois, repère du jour, une barre par version avec son avancement. */
function Frise({
  releases,
  selectedId,
  onSelect,
  day,
  today,
}: {
  releases: ReleaseView[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  day: (iso: string) => string;
  today: string;
}) {
  const t = useT();
  const V = t.planning.versions;
  const F = V.frise;
  const geometry = roadmapGeometry(releases, today, FRISE_WIDTH);
  const height = FRISE_AXIS_H + releases.length * FRISE_ROW_H + 8;
  const summary = F.summary(releases.length, day(today));
  return (
    <section className="ath-planning__frise" aria-label={F.label}>
      <svg
        className="ath-planning__frise-svg"
        viewBox={`0 0 ${FRISE_WIDTH} ${height}`}
        role="group"
        aria-label={summary}
      >
        {/* axe et graduations mensuelles */}
        <line
          x1={geometry.xOf(geometry.from)}
          x2={geometry.xOf(geometry.to)}
          y1={FRISE_AXIS_H - 6}
          y2={FRISE_AXIS_H - 6}
          className="ath-planning__frise-axis"
        />
        {geometry.ticks.map((tick) => (
          <g key={tick.date}>
            <line
              x1={tick.x}
              x2={tick.x}
              y1={FRISE_AXIS_H - 10}
              y2={FRISE_AXIS_H - 6}
              className="ath-planning__frise-tick"
            />
            <text x={tick.x} y={FRISE_AXIS_H - 14} className="ath-planning__frise-tick-label">
              {day(tick.date)}
            </text>
          </g>
        ))}
        {/* repère du jour : trait pointillé sur toute la hauteur, libellé en bas pour ne pas masquer les graduations */}
        {geometry.todayX !== null ? (
          <g>
            <line
              x1={geometry.todayX}
              x2={geometry.todayX}
              y1={FRISE_AXIS_H - 12}
              y2={height - 4}
              className="ath-planning__frise-today"
            />
            <text x={geometry.todayX} y={height - 6} className="ath-planning__frise-today-label">
              {F.today}
            </text>
          </g>
        ) : null}
        {/* une barre par version */}
        {releases.map((release, index) => {
          const state = releaseStateOf(release.state);
          const x = geometry.xOf(release.startsOn);
          const xEnd = Math.max(x + 6, geometry.xOf(release.endsOn));
          const y = FRISE_AXIS_H + 4 + index * FRISE_ROW_H;
          const pct = progressPercentOf(release);
          const isSelected = release.id === selectedId;
          // le libellé va à droite de la barre, à l'intérieur si elle est assez large, sinon à gauche
          const approx = release.name.length * 9 + 14;
          const fitsRight = xEnd + 8 + approx <= FRISE_WIDTH - 8;
          const fitsInside = !fitsRight && xEnd - x >= approx + 10;
          const label = fitsRight ? (
            <text x={xEnd + 6} y={y + FRISE_BAR_H - 3} className="ath-planning__frise-bar-label">
              {release.name}
            </text>
          ) : fitsInside ? (
            <text
              x={x + 6}
              y={y + FRISE_BAR_H - 3}
              className="ath-planning__frise-bar-label ath-planning__frise-bar-label--inside"
            >
              {release.name}
            </text>
          ) : (
            <text
              x={x - 6}
              y={y + FRISE_BAR_H - 3}
              textAnchor="end"
              className="ath-planning__frise-bar-label"
            >
              {release.name}
            </text>
          );
          const onKey = (event: KeyboardEvent) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              onSelect(release.id);
            }
          };
          return (
            <g
              key={release.id}
              role="button"
              tabIndex={0}
              aria-label={`${F.select(release.name)} — ${F.bar(release.name, day(release.startsOn), day(release.endsOn), V.list.states[state])}`}
              aria-pressed={isSelected}
              className={`ath-planning__frise-bar${isSelected ? ' ath-planning__frise-bar--selected' : ''}`}
              onClick={() => onSelect(release.id)}
              onKeyDown={onKey}
            >
              <rect
                x={x}
                y={y}
                width={xEnd - x}
                height={FRISE_BAR_H}
                rx={4}
                className="ath-planning__frise-track"
              />
              <rect
                x={x}
                y={y}
                width={Math.max(0, (xEnd - x) * (pct / 100))}
                height={FRISE_BAR_H}
                rx={4}
                className={`ath-planning__frise-fill ath-planning__frise-fill--${state}`}
              />
              {label}
            </g>
          );
        })}
      </svg>
      <details className="ath-planning__frise-table">
        <summary>{F.table.caption}</summary>
        <table>
          <thead>
            <tr>
              <th scope="col">{F.table.name}</th>
              <th scope="col">{F.table.startsOn}</th>
              <th scope="col">{F.table.endsOn}</th>
              <th scope="col">{F.table.state}</th>
              <th scope="col">{F.table.progress}</th>
            </tr>
          </thead>
          <tbody>
            {releases.map((release) => {
              const state = releaseStateOf(release.state);
              return (
                <tr key={release.id}>
                  <td>{release.name}</td>
                  <td>{day(release.startsOn)}</td>
                  <td>{day(release.endsOn)}</td>
                  <td>{V.list.states[state]}</td>
                  <td>{progressPercentOf(release)} %</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </details>
    </section>
  );
}

// — Le détail de la version sélectionnée ——————————————————————————————————————————————————————————————————————————

/** Le contenu, les actions et les notes de la version sélectionnée. */
function ReleaseDetail({
  project,
  release,
  canManage,
  reloadRoadmap,
  day,
}: {
  project: string;
  release: ReleaseView;
  canManage: boolean;
  reloadRoadmap: () => void;
  day: (iso: string) => string;
}) {
  const t = useT();
  const V = t.planning.versions;
  const D = V.detail;
  const navigate = useNavigate();
  const { search } = useLocation();
  const items = useReleaseItems(project, release.id);
  const notes = useReleaseNotes(project, release.id);
  const [publishOpen, setPublishOpen] = useState(false);
  const [keyInput, setKeyInput] = useState('');
  const [adding, setAdding] = useState(false);

  const state = releaseStateOf(release.state);
  const published = state === 'released';
  const rows = items.state.status === 'ready' ? items.state.value : [];

  useTicketSequence(rows.map((i) => i.key));
  const openTicket = (key: string) => navigate({ search: searchWith(search, key) });

  const reloadAll = useCallback(() => {
    reloadRoadmap();
    items.reload();
    notes.reload();
  }, [reloadRoadmap, items, notes]);

  const add = useCallback(async () => {
    const key = keyInput.trim();
    if (key === '' || adding) {
      if (key === '') notify({ message: D.add.empty });
      return;
    }
    setAdding(true);
    try {
      await api(
        'POST',
        `/v1/projects/${enc(project)}/releases/${enc(release.id)}/items`,
        assignBodyOf(key),
      );
      notify({ message: D.add.done(key, release.name) });
      setKeyInput('');
    } catch (error) {
      notify({ message: D.add.failed(readableOf(error)) });
    } finally {
      setAdding(false);
      reloadAll();
    }
  }, [keyInput, adding, project, release.id, release.name, D, reloadAll]);

  const remove = useCallback(
    async (key: string) => {
      try {
        await api(
          'DELETE',
          `/v1/projects/${enc(project)}/releases/${enc(release.id)}/items/${enc(key)}`,
        );
        notify({ message: D.remove.done(key) });
      } catch (error) {
        notify({ message: D.remove.failed(readableOf(error)) });
      }
      reloadAll();
    },
    [project, release.id, D, reloadAll],
  );

  const exportNotes = useCallback(() => {
    const markdown = notes.state.status === 'ready' ? notes.state.value : '';
    if (markdown === '') return;
    const file = notesFileName(release.name);
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = file;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    notify({ message: D.notes.exported(file) });
  }, [notes, release.name, D]);

  const ticketHref = useCallback(
    (key: string) => `/p/${enc(project)}/planning${searchWith(search, key)}`,
    [project, search],
  );

  return (
    <section className="ath-planning__detail" aria-label={D.section(release.name)}>
      <header className="ath-planning__detail-head">
        <h2 className="ath-planning__detail-title">{release.name}</h2>
        <StatePill state={RELEASE_STATE_PILL[state]} label={V.list.states[state]} />
        <span className="ath-planning__release-dates">
          {V.list.dates(day(release.startsOn), day(release.endsOn))}
        </span>
        <Gauge
          label={V.list.progress(progressPercentOf(release))}
          value={progressPercentOf(release)}
          valueText={`${progressPercentOf(release)} %`}
          size="sm"
          showLabel={false}
          className="ath-planning__release-gauge"
        />
        <span className="ath-planning__release-counts">
          {V.list.counts(release.doneItems, release.items, release.donePoints, release.totalPoints)}
        </span>
        <span className="ath-planning__detail-actions">
          {canManage && !published ? (
            <Button variant="secondary" size="sm" onPress={() => setPublishOpen(true)}>
              {D.publish}
            </Button>
          ) : null}
          {published ? <span className="ath-planning__published">{D.published}</span> : null}
        </span>
      </header>

      <section className="ath-planning__items" aria-labelledby={`ath-planning-items-${release.id}`}>
        <h3 id={`ath-planning-items-${release.id}`} className="ath-planning__section-title">
          {D.items.title}
        </h3>
        {!published ? (
          <form
            className="ath-planning__add"
            onSubmit={(event) => {
              event.preventDefault();
              void add();
            }}
          >
            <TextField
              label={D.add.label}
              hint={D.add.hint}
              value={keyInput}
              onChange={setKeyInput}
              mono
            />
            <Button variant="secondary" size="sm" type="submit" isDisabled={adding}>
              {adding ? D.add.adding : D.add.submit}
            </Button>
          </form>
        ) : null}
        {items.state.status === 'loading' ? (
          <Skeleton label={V.loading} lines={3} />
        ) : rows.length === 0 ? (
          <p className="ath-planning__empty">{D.items.empty}</p>
        ) : (
          <ul className="ath-planning__item-list">
            {rows.map((ticket) => (
              <li key={ticket.key} className="ath-planning__item-row">
                <KeyChip variant="plain" quiet size="sm">
                  {ticket.key}
                </KeyChip>
                <Button
                  variant="ghost"
                  size="sm"
                  className="ath-planning__item-title"
                  onPress={() => openTicket(ticket.key)}
                  aria-label={D.items.open(ticket.key, ticket.title)}
                >
                  {ticket.title}
                </Button>
                <StatusPill tone={itemTone(ticket.done)} label={ticket.statusName} />
                {ticket.points > 0 ? (
                  <span className="ath-planning__chip">{D.items.points(ticket.points)}</span>
                ) : null}
                {canManage && !published ? (
                  <MenuButton
                    iconOnly
                    icon="more"
                    variant="ghost"
                    size="sm"
                    label={D.items.menu(ticket.key)}
                    menuLabel={D.items.menu(ticket.key)}
                    items={[{ id: 'remove', label: D.remove.menu(ticket.key) } satisfies MenuEntry]}
                    onAction={() => void remove(ticket.key)}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="ath-planning__notes" aria-labelledby={`ath-planning-notes-${release.id}`}>
        <h3 id={`ath-planning-notes-${release.id}`} className="ath-planning__section-title">
          {D.notes.title}
        </h3>
        <div className="ath-planning__notes-actions">
          <Button
            variant="ghost"
            size="sm"
            onPress={exportNotes}
            isDisabled={notes.state.status !== 'ready'}
          >
            {D.notes.export}
          </Button>
        </div>
        {notes.state.status === 'loading' ? (
          <Skeleton label={V.publishDialog.notesLoading} lines={3} />
        ) : notes.state.status === 'error' || notes.state.status === 'notFound' ? (
          <p className="ath-planning__notes-error" role="alert">
            {D.notes.loadError}
          </p>
        ) : notes.state.value.trim() === '' ? (
          <p className="ath-planning__empty">{D.notes.empty}</p>
        ) : (
          <MarkdownView source={notes.state.value} ticketHref={ticketHref} headingLevel={4} />
        )}
      </section>

      {publishOpen ? (
        <PublishReleaseDialog
          project={project}
          release={release}
          open={publishOpen}
          onClose={() => setPublishOpen(false)}
          onPublished={reloadAll}
        />
      ) : null}
    </section>
  );
}
