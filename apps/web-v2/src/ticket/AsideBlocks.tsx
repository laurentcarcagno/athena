import { Button, ButtonLink } from '@athena/ui-v2';
import { formatDuration, type Locale } from '@athena/web-core';
import { useT } from '../i18n';
import { PipelineMark } from './CodeTab';
import { latestOf } from './code-model';
import { formatDateTime, formatNumber } from './format';
import type { TicketApproval } from './use-ticket-approval';
import type { FigureField } from './time-model';
import type { TicketCode } from './use-ticket-code';
import type { TicketTime } from './use-ticket-time';

type Level = 'h2' | 'h3';

/**
 * Le bloc « Développement » de la colonne des champs (planche Ticket) : la branche la plus récente avec son pipeline, la merge request la
 * plus récente avec son état, et les deux actions « Créer une branche » et « Rétroporter… ». Le détail, les commits et le suivi des
 * rétroportages sont dans l'onglet Code. Le bloc n'existe que s'il y a quelque chose à montrer ou à faire : un projet sans GitLab ni
 * dépôt n'offre pas une action qui ne peut qu'échouer.
 */
export function DevelopmentBlock({
  code,
  canWrite,
  titleLevel,
  onNewBranch,
  onBackport,
}: {
  code: TicketCode;
  canWrite: boolean;
  titleLevel: Level;
  onNewBranch: () => void;
  onBackport: () => void;
}) {
  const t = useT().ticket;
  const L = t.codeTab;
  const Title = titleLevel;
  if (code.load.status !== 'ready') return null;
  const branch = latestOf(code.load.refs, 'branch');
  const mr = latestOf(code.load.refs, 'mr');
  const canCreate = code.repos.status === 'ready' && code.repos.repos.length > 0;
  if (!branch && !mr && !canWrite) return null;
  return (
    <section className="ath-ticket__block ath-development" aria-label={t.development.title}>
      <Title className="ath-ticket__section-title">{t.development.title}</Title>
      <div className="ath-development__line">
        {branch ? (
          <>
            <span className="ath-code__ref" translate="no">
              {branch.ref}
            </span>
            <PipelineMark pipeline={branch.pipeline ?? mr?.pipeline ?? null} />
          </>
        ) : (
          <span className="ath-code__plain">{t.development.noBranch}</span>
        )}
      </div>
      <div className="ath-development__line">
        {mr ? (
          <>
            <span translate="no">{L.mrName(mr.ref)}</span>
            {mr.state !== '' ? (
              <span className="ath-code__plain">{L.mrState(mr.state)}</span>
            ) : null}
            {mr.url ? (
              <ButtonLink
                href={mr.url}
                target="_blank"
                rel="noopener noreferrer"
                variant="ghost"
                size="sm"
                aria-label={L.openLabel(L.mrName(mr.ref))}
              >
                {L.open}
              </ButtonLink>
            ) : null}
          </>
        ) : (
          <span className="ath-code__plain">{t.development.noMr}</span>
        )}
      </div>
      {canWrite ? (
        <div className="ath-development__actions">
          {canCreate ? (
            <Button variant="secondary" size="sm" onPress={onNewBranch}>
              {L.newBranch}
            </Button>
          ) : null}
          <Button variant="secondary" size="sm" onPress={onBackport}>
            {L.backportNew}
          </Button>
        </div>
      ) : null}
    </section>
  );
}

/**
 * Le bloc « Temps » de la colonne des champs (planche Ticket) : l'estimé, le passé et le reste. Le passé est la somme du temps saisi ;
 * l'estimé et le reste sont deux champs du tracker (rôles `estimate` et `remaining`), écrits tels quels : l'API n'en donne pas l'unité
 * (des points dans les gabarits agiles, des jours ailleurs), le nom du champ la porte et se lit avec le nombre. Un champ absent du
 * tracker ou illisible pour la personne se montre « — ». Rien n'est calculé entre ces trois nombres : ils n'ont pas la même unité.
 */
export function TimeBlock({
  time,
  estimate,
  remaining,
  locale,
  titleLevel,
}: {
  time: TicketTime;
  estimate: FigureField | undefined;
  remaining: FigureField | undefined;
  locale: Locale;
  titleLevel: Level;
}) {
  const t = useT().ticket;
  const F = t.figures;
  const Title = titleLevel;
  const figure = (field: FigureField | undefined) =>
    field === undefined || field.value === null ? F.none : formatNumber(field.value, locale);
  const spent = time.load.status === 'ready' ? formatDuration(time.load.totalMinutes) : F.none;
  const tiles: { id: string; label: string; value: string; field?: string }[] = [
    {
      id: 'estimated',
      label: F.estimated,
      value: figure(estimate),
      ...(estimate ? { field: estimate.label } : {}),
    },
    { id: 'spent', label: F.spent, value: spent },
    {
      id: 'remaining',
      label: F.remaining,
      value: figure(remaining),
      ...(remaining ? { field: remaining.label } : {}),
    },
  ];
  return (
    <section className="ath-ticket__block ath-figures" aria-label={F.label}>
      <Title className="ath-ticket__section-title">{F.title}</Title>
      <dl className="ath-figures__tiles">
        {tiles.map((tile) => (
          <div
            key={tile.id}
            className="ath-figures__tile"
            {...(tile.field ? { title: tile.field } : {})}
          >
            <dt>{tile.label}</dt>
            <dd>
              {tile.value}
              {tile.field && tile.value !== F.none ? (
                <span className="ath-visually-hidden"> ({F.fieldOf(tile.field)})</span>
              ) : null}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/**
 * Le bloc « Approbation » de la colonne des champs (planche Ticket) : l'étape courante du circuit avec chaque personne désignée,
 * sa décision et sa date (« ✓ Chloé R. — approuvé le 19 nov. », « ○ Assurance qualité — en attente »). Le bloc n'existe que quand
 * un circuit est défini sur le tracker ; le détail des étapes et les décisions sont dans l'onglet Approbation.
 */
export function ApprovalBlock({
  approval,
  locale,
  titleLevel,
}: {
  approval: TicketApproval;
  locale: Locale;
  titleLevel: Level;
}) {
  const t = useT().ticket;
  const B = t.approvalBlock;
  const Title = titleLevel;
  if (approval.load.status !== 'ready' || !approval.load.view.configured) return null;
  const view = approval.load.view;
  const step =
    view.state === 'pending'
      ? (view.steps.find((s) => s.position === view.currentStep) ?? null)
      : (view.steps.at(-1) ?? null);
  const rows = step
    ? [
        ...step.approvers.map((approver) => ({
          name: approver.displayName,
          decision: step.decisions.find((d) => d.approver === approver.subject) ?? null,
        })),
        ...(step.role ? [{ name: B.roleQa, decision: null as null }] : []),
      ]
    : [];
  return (
    <section className="ath-ticket__block ath-approval-block" aria-label={B.title}>
      <Title className="ath-ticket__section-title">{B.title}</Title>
      <p className="ath-approval-block__state">{B.state(view.state)}</p>
      {rows.length > 0 ? (
        <ul className="ath-approval-block__rows">
          {rows.map((row) => (
            <li className="ath-approval-block__row" key={row.name}>
              <span aria-hidden="true" className="ath-approval-block__mark">
                {row.decision ? (row.decision.decision === 'approved' ? '✓' : '✗') : '○'}
              </span>
              <span className="ath-approval-block__who">{row.name}</span>
              <span className="ath-approval-block__when">
                {row.decision
                  ? B.decidedOn(
                      row.decision.decision === 'approved' ? B.approved : B.rejected,
                      row.decision.decidedAt !== ''
                        ? formatDateTime(row.decision.decidedAt, locale)
                        : '',
                    )
                  : B.pending}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
