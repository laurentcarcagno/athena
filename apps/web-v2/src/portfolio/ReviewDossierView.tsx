import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Button,
  ButtonLink,
  ErrorState,
  KeyChip,
  MarkingBanner,
  Skeleton,
  StatePill,
  TextArea,
} from '@athena/ui-v2';
import { api, ApiError, getProtectionLevel, type Locale } from '@athena/web-core';
import { useLocale, useT } from '../i18n';
import { formatDay } from '../ticket/format';
import { useSession } from '../session/session';
import { useShell } from '../shell/shell-context';
import { hasAny } from '../shell/roles';
import { notify } from '../shell/toasts';
import {
  HEALTH_TONE,
  reviewHoldBodyOf,
  reviewSummaryBodyOf,
  type ReviewDossier,
  type SnapshotLine,
} from './portfolio-model';
import { PILOTAGE_ROLES, WRITE_ROLES, useReviewDossier } from './use-portfolio';

const enc = encodeURIComponent;

/** Erreur lisible d'une écriture : le message serveur s'il est nommé, sinon l'exception. */
const readableOf = (error: unknown): string =>
  error instanceof ApiError
    ? error.readable
    : error instanceof Error
      ? error.message
      : String(error);

/**
 * Le dossier de revue imprimable (`/portefeuilles/:clé/revues/:id`, L55, maquette « Portefeuille » — le bouton
 * « Exporter en PDF ») : lu par `GET /v1/portfolios/:clé/reviews/:id` — la revue et **l'instantané figé à sa
 * création** (jamais les données du jour) : compte rendu, tuiles, tableau de santé figé, puis une section par projet
 * en difficulté. Imprimé **par le navigateur** en A4 (bouton « Exporter en PDF », `window.print()`, `@page A4`, coque
 * masquée à l'impression, une page par projet en difficulté), avec le **marquage** de l'instance en tête de la feuille
 * (même `MarkingBanner` que la fiche projet, L52). Une revue en brouillon reste modifiable (admin, pmo) : compte rendu
 * (`PATCH …/reviews/:id`) et « Marquer comme tenue » (une revue tenue n'est plus modifiable, 409 dit par l'API).
 * Lecture réservée aux rôles de pilotage.
 */
export function ReviewDossierView({ clé, id }: { clé: string; id: string }) {
  const t = useT();
  const D = t.portfolio.dossier;
  const S = t.portfolio.sante.table;
  const locale = useLocale();
  const shell = useShell();
  const { state: sessionState } = useSession();
  const protection =
    sessionState.status === 'ready'
      ? (sessionState.session.protectionLevel ?? '')
      : getProtectionLevel();
  const canRead = hasAny(shell.roles, PILOTAGE_ROLES);
  const canWrite = hasAny(shell.roles, WRITE_ROLES);
  const dossier = useReviewDossier(clé, canRead, id);
  const data = dossier.state.status === 'ready' ? dossier.state.value : null;

  const [summary, setSummary] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const patch = async (body: { summary?: string; state?: 'draft' | 'held' }, toast: string) => {
    setPending(true);
    setFailure(null);
    try {
      await api<unknown>('PATCH', `/v1/portfolios/${enc(clé)}/reviews/${enc(id)}`, body);
      notify({ message: toast });
      setSummary(null);
      dossier.reload();
    } catch (error) {
      setFailure(D.summary.failed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  const day = (iso: string | null) => (iso ? formatDay(iso, locale) : D.table.none);

  return (
    <div className="ath-portfolio__dossier-screen">
      <div className="ath-portfolio__dossier-head">
        <KeyChip>{clé}</KeyChip>
        <h2 className="ath-portfolio__section-title">{D.title}</h2>
        <div className="ath-page__actions">
          <ButtonLink href={`/portefeuilles/${enc(clé)}/revues`} variant="secondary" size="sm">
            {D.back}
          </ButtonLink>
          <Button variant="primary" size="sm" onPress={() => window.print()}>
            {D.print}
          </Button>
        </div>
      </div>
      {dossier.state.status === 'loading' ? (
        <Skeleton label={D.loadError.title} lines={6} />
      ) : dossier.state.status === 'error' ? (
        <ErrorState
          title={D.loadError.title}
          retry={{ label: D.loadError.retry, onPress: dossier.reload }}
          headingLevel={3}
        />
      ) : !canRead || data === null ? (
        <p className="ath-portfolio__panel-note">{D.reserved}</p>
      ) : (
        <DossierArticle
          dossier={data}
          protection={protection}
          locale={locale}
          canWrite={canWrite && data.review.state === 'draft'}
          summary={summary}
          setSummary={setSummary}
          pending={pending}
          failure={failure}
          onSave={() => void patch(reviewSummaryBodyOf(summary ?? ''), D.summary.saved)}
          onHold={() => void patch(reviewHoldBodyOf(), D.summary.heldToast)}
          day={day}
          healthStates={S.healthStates}
        />
      )}
    </div>
  );
}

/** La feuille imprimable : marquage en tête, compte rendu, tuiles, tableau figé, une section par projet en difficulté. */
function DossierArticle({
  dossier,
  protection,
  locale,
  canWrite,
  summary,
  setSummary,
  pending,
  failure,
  onSave,
  onHold,
  day,
  healthStates,
}: {
  dossier: ReviewDossier;
  protection: string;
  locale: Locale;
  canWrite: boolean;
  summary: string | null;
  setSummary: (value: string | null) => void;
  pending: boolean;
  failure: string | null;
  onSave: () => void;
  onHold: () => void;
  day: (iso: string | null) => string;
  healthStates: Record<'ok' | 'attention' | 'critical', string>;
}) {
  const t = useT();
  const D = t.portfolio.dossier;
  const { review, portfolio, snapshot } = dossier;
  const critical = snapshot.lines.filter((l) => l.health === 'critical');
  const editing = summary !== null;

  return (
    <article
      className="ath-dossier"
      aria-label={D.ariaLabel(portfolio.name, review.heldOn ? day(review.heldOn) : D.table.none)}
    >
      {protection ? (
        <MarkingBanner className="ath-dossier__marking" detail={t.shell.markingDetail}>
          {protection}
        </MarkingBanner>
      ) : null}
      <header className="ath-dossier__head">
        <h2 className="ath-dossier__portfolio">{portfolio.name}</h2>
        <p className="ath-dossier__meta">
          {D.summary.heldOn(review.heldOn ? day(review.heldOn) : D.table.none)} ·{' '}
          {D.frozen(day(snapshot.takenAt.slice(0, 10)))} ·{' '}
          {D.printedAt(formatDay(new Date().toISOString(), locale))} · {D.a4Note}
        </p>
      </header>

      <section className="ath-dossier__section" aria-labelledby="ath-dossier-summary">
        <h3 className="ath-dossier__section-title" id="ath-dossier-summary">
          {D.summary.title}
        </h3>
        <p>
          <StatePill
            state={review.state === 'held' ? 'validated' : 'in-progress'}
            label={D.summary.states[review.state]}
          />{' '}
          · {D.summary.createdBy(review.createdBy)}
        </p>
        {editing ? (
          <div className="ath-form">
            <TextArea
              label={D.summary.edit}
              value={summary ?? ''}
              maxLength={4000}
              rows={5}
              onChange={(value) => setSummary(value)}
            />
            <div className="ath-page__actions">
              <Button
                variant="secondary"
                size="sm"
                onPress={() => {
                  setSummary(null);
                }}
              >
                {t.portfolio.revues.dialog.cancel}
              </Button>
              <Button variant="primary" size="sm" isPending={pending} onPress={onSave}>
                {pending ? D.summary.saving : D.summary.save}
              </Button>
            </div>
          </div>
        ) : (
          <>
            {review.summary ? <p>{review.summary}</p> : <p>{D.summary.noSummary}</p>}
            {canWrite ? (
              <div className="ath-page__actions ath-dossier__actions">
                <Button variant="secondary" size="sm" onPress={() => setSummary(review.summary)}>
                  {D.summary.edit}
                </Button>
                <Button variant="primary" size="sm" isPending={pending} onPress={onHold}>
                  {pending ? D.summary.holding : D.summary.markHeld}
                </Button>
              </div>
            ) : null}
          </>
        )}
        {failure !== null ? (
          <p className="ath-form__error" role="alert">
            {failure}
          </p>
        ) : null}
      </section>

      <section className="ath-dossier__section" aria-labelledby="ath-dossier-tiles">
        <h3 className="ath-dossier__section-title" id="ath-dossier-tiles">
          {D.tiles.title}
        </h3>
        <p className="ath-dossier__tiles">
          {D.tiles.projects(snapshot.totals.projects)} ·{' '}
          {(
            [
              ['ok', snapshot.totals.byHealth.ok],
              ['attention', snapshot.totals.byHealth.attention],
              ['critical', snapshot.totals.byHealth.critical],
            ] as const
          ).map(([health, count]) => (
            <span key={health} className="ath-dossier__tile">
              <StatePill state={HEALTH_TONE[health]} label={healthStates[health]} count={count} />
            </span>
          ))}{' '}
          · {snapshot.totals.late} {D.tiles.late} · {snapshot.totals.blocked} {D.tiles.blocked} ·{' '}
          {D.tiles.progress(snapshot.totals.progress)}
        </p>
      </section>

      <section className="ath-dossier__section" aria-labelledby="ath-dossier-table">
        <h3 className="ath-dossier__section-title" id="ath-dossier-table">
          {D.table.title}
        </h3>
        {snapshot.lines.length === 0 ? (
          <p>{D.table.empty}</p>
        ) : (
          <div className="ath-dossier__table">
            <table>
              <caption>{D.table.caption(snapshot.lines.length)}</caption>
              <thead>
                <tr>
                  <th scope="col">{D.table.columns.project}</th>
                  <th scope="col">{D.table.columns.health}</th>
                  <th scope="col">{D.table.columns.declared}</th>
                  <th scope="col">{D.table.columns.phase}</th>
                  <th scope="col">{D.table.columns.nextReview}</th>
                  <th scope="col">{D.table.columns.plannedEnd}</th>
                  <th scope="col">{D.table.columns.late}</th>
                  <th scope="col">{D.table.columns.blocked}</th>
                  <th scope="col">{D.table.columns.maxRisk}</th>
                </tr>
              </thead>
              <tbody>
                {snapshot.lines.map((l) => (
                  <SnapshotRow key={l.key} line={l} day={day} healthStates={healthStates} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {critical.map((l) => (
        <section
          key={l.key}
          className="ath-dossier__section ath-dossier__critical"
          aria-label={D.critical.title(l.key, l.name)}
        >
          <h3 className="ath-dossier__section-title">{D.critical.title(l.key, l.name)}</h3>
          <p>
            <StatePill state={HEALTH_TONE[l.health]} label={healthStates[l.health]} />
            {l.overridden ? ` · ${D.table.forced}` : ''} ·{' '}
            {D.critical.line(l.phase ?? D.table.none, day(l.nextReview), day(l.plannedEnd))}
          </p>
          <p>
            {D.critical.metrics(
              l.progress,
              l.open,
              l.late,
              l.blocked,
              l.maxRisk !== null ? String(l.maxRisk) : D.table.none,
            )}
          </p>
        </section>
      ))}
    </article>
  );
}

/** Une ligne du tableau figé : la clé mène au projet. */
function SnapshotRow({
  line,
  day,
  healthStates,
}: {
  line: SnapshotLine;
  day: (iso: string | null) => string;
  healthStates: Record<'ok' | 'attention' | 'critical', string>;
}) {
  const D = useT().portfolio.dossier;
  return (
    <tr>
      <td>
        <Link className="ath-dossier__mono" to={`/p/${enc(line.key)}`}>
          {line.key}
        </Link>{' '}
        <span>{line.name}</span>
      </td>
      <td>
        <StatePill state={HEALTH_TONE[line.health]} label={healthStates[line.health]} />
        {line.overridden ? ` · ${D.table.forced}` : ''}
      </td>
      <td>
        {line.declaredHealth !== null ? (
          <StatePill
            state={HEALTH_TONE[line.declaredHealth]}
            label={healthStates[line.declaredHealth]}
          />
        ) : (
          D.table.none
        )}
      </td>
      <td className="ath-dossier__mono">{line.phase ?? D.table.none}</td>
      <td>{day(line.nextReview)}</td>
      <td>{day(line.plannedEnd)}</td>
      <td className="ath-dossier__num">{line.late}</td>
      <td className="ath-dossier__num">{line.blocked}</td>
      <td className="ath-dossier__num">{line.maxRisk ?? D.table.none}</td>
    </tr>
  );
}
