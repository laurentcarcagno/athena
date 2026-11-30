import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Button,
  ButtonLink,
  ErrorState,
  KeyChip,
  MarkingBanner,
  Skeleton,
  StatePill,
} from '@athena/ui-v2';
import { getProtectionLevel } from '@athena/web-core';
import { useLocale, useT } from '../i18n';
import { formatDay } from '../ticket/format';
import { HEALTH_PILL } from '../dashboard/widget-model';
import {
  NOTE_PILL,
  datesOf,
  worstLevelOf,
  type NoteLevel,
  type StatusNote,
} from '../overview/overview-model';
import { useSession } from '../session/session';
import type { WidgetLoad } from '../dashboard/use-widgets';
import {
  useSheetKpis,
  useSheetLifecycle,
  useSheetMeta,
  useSheetNote,
  useSheetRisks,
  useSheetTemplate,
} from './use-sheet';
import { SHEET_RISK_LIMIT, topRisksOf } from './sheet-model';
import './sheet.css';

const enc = encodeURIComponent;

/**
 * La fiche projet imprimable (`/p/:p/fiche`, L52, écran `sheet`, action de l'en-tête de la vue d'ensemble) :
 * une page — santé et état, météo (dernière note), phases et revues, risques principaux — imprimée par le
 * navigateur en A4 (bouton « Imprimer », `window.print()` ; la coque est masquée à l'impression et la feuille
 * tient une page). Le **marquage** de l'instance (niveau de protection de la session) est répété en tête de la
 * feuille, imprimé avec ses couleurs comme le bandeau de la coque.
 */
export function SheetScreen() {
  const { p = '' } = useParams();
  const t = useT();
  const F = t.fiche;
  const locale = useLocale();
  const { state: sessionState } = useSession();
  const protection =
    sessionState.status === 'ready'
      ? (sessionState.session.protectionLevel ?? '')
      : getProtectionLevel();

  const kpis = useSheetKpis(p);
  const meta = useSheetMeta(p);
  const note = useSheetNote(p);
  const life = useSheetLifecycle(p);
  const tpl = useSheetTemplate(p);
  const risks = useSheetRisks(p);

  const projectName =
    kpis.state.status === 'ready' && kpis.state.value.project.name !== ''
      ? kpis.state.value.project.name
      : p;
  const day = (iso: string | null) =>
    iso ? <time dateTime={iso}>{formatDay(iso, locale)}</time> : F.notSet;

  return (
    <div className="ath-page ath-sheet-screen">
      <div className="ath-sheet-screen__head">
        <KeyChip>{p}</KeyChip>
        <h1 className="ath-page__title">{t.shell.screens.sheet}</h1>
        <div className="ath-page__actions">
          <ButtonLink href={`/p/${enc(p)}`} variant="secondary">
            {F.back}
          </ButtonLink>
          <Button variant="primary" onPress={() => window.print()}>
            {F.print}
          </Button>
        </div>
      </div>

      <article className="ath-sheet" aria-label={F.ariaLabel(p)}>
        {protection ? (
          <MarkingBanner className="ath-sheet__marking" detail={t.shell.markingDetail}>
            {protection}
          </MarkingBanner>
        ) : null}
        <header className="ath-sheet__head">
          <h2 className="ath-sheet__project">{projectName}</h2>
          <p className="ath-sheet__meta">
            {F.printedAt(formatDay(new Date().toISOString(), locale))} · {F.a4Note}
          </p>
        </header>

        <SheetSection
          label={F.health}
          state={kpis.state}
          reload={kpis.reload}
          skeleton={F.loading}
          errorTitle={F.loadError.title}
          retryLabel={F.loadError.retry}
        >
          {(k) => (
            <>
              <p>
                <StatePill
                  state={HEALTH_PILL[k.health.state]}
                  label={`${t.overview.health.label} : ${t.overview.health.states[k.health.state]}`}
                />{' '}
                · {F.state} :{' '}
                {life.state.status === 'ready' && life.state.value !== null
                  ? life.state.value.name
                  : F.notSet}
              </p>
              <p>
                {F.progress} : <strong>{k.progress.percent} %</strong> · {F.openCount} :{' '}
                <strong>{k.open}</strong> · {F.late} : <strong>{k.late}</strong> · {F.blocked} :{' '}
                <strong>{k.blocked}</strong>
              </p>
              <p>
                {F.dates} :{' '}
                {datesOf(
                  meta.state.status === 'ready'
                    ? meta.state.value
                    : { plannedStart: null, plannedEnd: null },
                  (iso) => formatDay(iso, locale),
                ) ?? F.notSet}{' '}
                · {F.sponsor} :{' '}
                {meta.state.status === 'ready'
                  ? (meta.state.value.sponsorName ?? F.notSet)
                  : F.notSet}{' '}
                · {F.manager} :{' '}
                {k.project.managers.length > 0 ? k.project.managers.join(', ') : F.notSet}
              </p>
            </>
          )}
        </SheetSection>

        <SheetSection
          label={F.weather}
          state={note.state}
          reload={note.reload}
          skeleton={F.loading}
          errorTitle={F.loadError.title}
          retryLabel={F.loadError.retry}
        >
          {(notes) => <WeatherBody note={notes[0] ?? null} locale={locale} />}
        </SheetSection>

        <SheetSection
          label={F.phases}
          state={tpl.state}
          reload={tpl.reload}
          skeleton={F.loading}
          errorTitle={F.loadError.title}
          retryLabel={F.loadError.retry}
        >
          {(status) => <PhasesBody project={p} status={status} day={day} />}
        </SheetSection>

        <SheetSection
          label={F.risks}
          state={risks.state}
          reload={risks.reload}
          skeleton={F.loading}
          errorTitle={F.loadError.title}
          retryLabel={F.loadError.retry}
        >
          {(list) => <RisksBody project={p} risks={topRisksOf(list, SHEET_RISK_LIMIT)} />}
        </SheetSection>
      </article>
    </div>
  );
}

/** Une section de la fiche : squelette au chargement, erreur avec réessai, sinon le contenu. */
function SheetSection<T>({
  label,
  state,
  reload,
  skeleton,
  errorTitle,
  retryLabel,
  children,
}: {
  label: string;
  state: WidgetLoad<T>;
  reload: () => void;
  skeleton: string;
  errorTitle: string;
  retryLabel: string;
  children: (value: T) => ReactNode;
}) {
  const id = `ath-sheet-${label.replace(/[^\p{L}]+/gu, '-').toLowerCase()}`;
  return (
    <section className="ath-sheet__section" aria-labelledby={id}>
      <h2 className="ath-sheet__section-title" id={id}>
        {label}
      </h2>
      {state.status === 'loading' ? (
        <Skeleton label={skeleton} lines={2} />
      ) : state.status === 'error' ? (
        <ErrorState compact title={errorTitle} retry={{ label: retryLabel, onPress: reload }} />
      ) : (
        children(state.value)
      )}
    </section>
  );
}

/** La météo : la dernière note de statut, ses axes en pastilles nommées, le commentaire et l'auteur. */
function WeatherBody({
  note,
  locale,
}: {
  note: StatusNote | null;
  locale: ReturnType<typeof useLocale>;
}) {
  const t = useT();
  const F = t.fiche;
  const O = t.overview.note;
  if (note === null) return <p>{F.noWeather}</p>;
  const axes: Array<[string, NoteLevel | null]> = [
    ['schedule', note.schedule],
    ['scope', note.scope],
    ['risk', note.risk],
    ['resources', note.resources],
    ['cost', note.cost],
  ];
  return (
    <>
      <ul className="ath-sheet__axes" aria-label={O.title}>
        {axes.map(([axis, level]) =>
          level === null ? null : (
            <li key={axis}>
              <StatePill
                state={NOTE_PILL[level]}
                label={`${O.axes[axis as keyof typeof O.axes]} : ${O.levels[level]}`}
              />
            </li>
          ),
        )}
      </ul>
      {note.comment !== '' ? <p>{note.comment}</p> : null}
      <p className="ath-sheet__meta">
        {F.writtenBy(
          note.authorName ?? note.author,
          formatDay(note.writtenAt.slice(0, 10), locale),
        )}
      </p>
    </>
  );
}

/** Les phases et revues du gabarit appliqué : la phase courante marquée, revues prévues/tenues, décisions. */
function PhasesBody({
  project,
  status,
  day,
}: {
  project: string;
  status: import('../reports/conformite-model').TemplateStatus | null;
  day: (iso: string | null) => ReactNode;
}) {
  const t = useT();
  const F = t.fiche;
  const P = t.reports.conformite.phases;
  const phases = (status?.phases ?? []).filter((ph) => !ph.offTemplate);
  if (status === null || phases.length === 0) return <p>{F.noPhases}</p>;
  return (
    <ol className="ath-sheet__phases">
      {phases.map((ph) => (
        <li key={ph.key} aria-current={ph.key === status.phase ? 'step' : undefined}>
          <strong>{ph.name}</strong>
          {ph.review ? ` (${ph.review.toUpperCase()})` : ''}
          {ph.key === status.phase ? ` · ${P.current}` : ''} · {P.review} {P.reviewPlanned}{' '}
          {day(ph.record.reviewPlannedOn)}
          {ph.record.reviewHeldOn ? (
            <>
              {' '}
              · {P.reviewHeld} {day(ph.record.reviewHeldOn)}
            </>
          ) : null}
          {ph.record.decision ? <> · {P.gate.decisions[ph.record.decision]}</> : null}
        </li>
      ))}
    </ol>
  );
}

/** Les cinq risques ouverts notés les plus critiques, en liens vers leurs fiches. */
function RisksBody({ project, risks }: { project: string; risks: ReturnType<typeof topRisksOf> }) {
  const t = useT();
  const F = t.fiche;
  if (risks.length === 0) return <p>{F.noRisks}</p>;
  return (
    <ul className="ath-sheet__risks">
      {risks.map((r) => (
        <li key={r.key}>
          <Link
            className="ath-sheet__mono"
            to={`/p/${enc(project)}/a/${enc(r.key)}`}
            aria-label={F.riskLink(r.key)}
          >
            {r.key}
          </Link>{' '}
          {r.title} · {F.riskCriticality(r.criticality ?? 0)}
        </li>
      ))}
    </ul>
  );
}
