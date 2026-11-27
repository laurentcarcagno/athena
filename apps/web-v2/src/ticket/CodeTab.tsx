import { useEffect, useRef, useState } from 'react';
import { Button, ButtonLink, Modal, Skeleton, StatePill, type SemanticState } from '@athena/ui-v2';
import { ApiError, api, errorMessage } from '@athena/web-core';
import { useLocale, useT } from '../i18n';
import { notify } from '../shell/toasts';
import {
  isTicketBranch,
  pipelineOutcome,
  type Backport,
  type CodeKind,
  type PipelineOutcome,
} from './code-model';
import { formatDay } from './format';
import type { TicketCode } from './use-ticket-code';

const enc = encodeURIComponent;

/** Les trois lignes de références se lisent dans cet ordre : la branche, la merge request qui en vient, les commits. */
const KIND_ORDER: Record<CodeKind, number> = { branch: 0, mr: 1, commit: 2 };

const PIPELINE_STATE: Record<Exclude<PipelineOutcome, 'other'>, SemanticState> = {
  success: 'validated',
  failed: 'blocking',
  running: 'in-progress',
};

/** L'état d'un pipeline en toutes lettres : une pastille (réussi, en échec, en cours) ou, pour un état sans jugement, le texte seul. */
export function PipelineMark({ pipeline }: { pipeline: string | null }) {
  const L = useT().ticket.codeTab.pipeline;
  const outcome = pipelineOutcome(pipeline);
  if (outcome === null || pipeline === null) return null;
  if (outcome === 'other') return <span className="ath-code__plain">{L.other(pipeline)}</span>;
  return <StatePill state={PIPELINE_STATE[outcome]} label={L[outcome]} />;
}

/**
 * L'onglet Code d'un ticket : les branches, merge requests et commits que GitLab a reliés à lui, et ses rétroportages (branches de
 * maintenance où il doit aussi arriver). Depuis le ticket on crée une branche, on ouvre une merge request depuis une branche du ticket,
 * on planifie des rétroportages et, pour l'administration (règle du serveur), on en annule un en attente.
 *
 * Les dépôts et GitLab sont ceux du projet : sans dépôt relié (ou sans GitLab), la création est dite impossible au lieu d'être offerte
 * pour échouer. Ces actions n'écrivent pas le ticket : elles ne prennent pas le verrou d'édition et restent permises quand une autre
 * personne le tient.
 */
export interface CodeTabProps {
  project: string;
  ticketKey: string;
  code: TicketCode;
  /** Rôle d'écriture du ticket : créer une branche, une merge request, des rétroportages. */
  canWrite: boolean;
  /** L'administration seule annule un rétroportage (règle du serveur). */
  canCancel: boolean;
  onNewBranch: () => void;
  onNewMr: (branch: string) => void;
  onBackport: () => void;
}

export function CodeTab({
  project,
  ticketKey,
  code,
  canWrite,
  canCancel,
  onNewBranch,
  onNewMr,
  onBackport,
}: CodeTabProps) {
  const t = useT().ticket;
  const L = t.codeTab;
  const locale = useLocale();
  const root = useRef<HTMLDivElement>(null);
  const backportButton = useRef<HTMLButtonElement>(null);
  const [canceling, setCanceling] = useState<Backport | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const wantFocus = useRef(false);
  const closing = useRef(false);

  // On revient sur l'onglet : GitLab a pu parler depuis la dernière lecture (le flux n'en dit rien), on relit si elle date.
  const { refresh } = code;
  useEffect(() => {
    refresh(5_000);
  }, [refresh]);

  // Après l'annulation d'un rétroportage la ligne disparaît quand la relecture revient : le focus attend ce retour, et n'est repris que
  // s'il se serait perdu (sur `body`, dans l'onglet, ou dans la fenêtre qui se ferme).
  useEffect(() => {
    if (!wantFocus.current) return;
    wantFocus.current = false;
    const active = document.activeElement;
    const leaving = closing.current && active?.closest('[role="alertdialog"]') != null;
    closing.current = false;
    const lost =
      active === null ||
      active === document.body ||
      root.current?.contains(active) === true ||
      leaving;
    if (lost) backportButton.current?.focus();
  }, [code.backports]);

  const cancel = async (backport: Backport) => {
    if (busy) return;
    setBusy(true);
    setFailure(null);
    try {
      await api(
        'POST',
        `/v1/projects/${enc(project)}/artifacts/${enc(ticketKey)}/backports/cancel`,
        { branch: backport.branch },
      );
      notify({ message: L.backportCanceled(backport.branch) });
      wantFocus.current = true;
      code.reload();
    } catch (error) {
      closing.current = false;
      setFailure(
        L.backportCancelFailed(error instanceof ApiError ? error.readable : errorMessage(error)),
      );
    } finally {
      setBusy(false);
    }
  };

  const { load, backports, repos } = code;
  if (load.status === 'loading') return <Skeleton label={L.loading} lines={3} />;
  if (load.status === 'error')
    return (
      <div role="alert" className="ath-ticket__notice ath-ticket__notice--error">
        <p>{L.failed(load.message)}</p>
        <Button variant="secondary" size="sm" onPress={code.reload}>
          {L.retry}
        </Button>
      </div>
    );

  const refs = [...load.refs].sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind]);
  const hasMr = load.refs.some((ref) => ref.kind === 'mr');
  const canCreate = repos.status === 'ready' && repos.repos.length > 0;
  const reason =
    repos.status === 'unavailable'
      ? L.noGitlab
      : repos.status === 'ready' && !canCreate
        ? L.noRepos
        : null;
  const backportRows = backports.status === 'ready' ? backports.rows : [];

  return (
    <div ref={root} className="ath-code">
      {canWrite ? (
        <div className="ath-code__actions">
          <Button variant="secondary" size="sm" isDisabled={!canCreate} onPress={onNewBranch}>
            {L.newBranch}
          </Button>
          <Button ref={backportButton} variant="secondary" size="sm" onPress={onBackport}>
            {L.backportNew}
          </Button>
        </div>
      ) : null}
      {canWrite && reason ? <p className="ath-ticket__hint">{reason}</p> : null}

      {refs.length === 0 ? (
        <p className="ath-ticket__hint">{canWrite ? L.emptyWrite : L.empty}</p>
      ) : (
        <ul className="ath-links__list" aria-label={L.listLabel}>
          {refs.map((ref) => (
            <li key={`${ref.kind}:${ref.ref}`} className="ath-links__row ath-code__row">
              <span className="ath-links__relation">{L.kind[ref.kind]}</span>
              <span className="ath-code__ref" translate="no">
                {ref.kind === 'mr'
                  ? L.mrName(ref.ref)
                  : ref.kind === 'commit'
                    ? ref.ref.slice(0, 8)
                    : ref.ref}
              </span>
              <span className="ath-links__title">{ref.kind === 'branch' ? '' : ref.title}</span>
              {ref.kind === 'mr' && ref.state !== '' ? (
                <span className="ath-code__plain">{L.mrState(ref.state)}</span>
              ) : null}
              <PipelineMark pipeline={ref.pipeline} />
              <span className="ath-links__actions">
                {canWrite &&
                canCreate &&
                ref.kind === 'branch' &&
                !hasMr &&
                isTicketBranch(ref.ref, ticketKey) ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    aria-label={L.newMrLabel(ref.ref)}
                    onPress={() => onNewMr(ref.ref)}
                  >
                    {L.newMr}
                  </Button>
                ) : null}
                {ref.url ? (
                  <ButtonLink
                    href={ref.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    variant="ghost"
                    size="sm"
                    aria-label={L.openLabel(ref.kind === 'mr' ? L.mrName(ref.ref) : ref.ref)}
                  >
                    {L.open}
                  </ButtonLink>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      )}

      <section className="ath-code__backports" aria-label={L.backportsLabel}>
        <h3 className="ath-ticket__block-title">{L.backports}</h3>
        {backports.status === 'error' ? (
          <p role="status" className="ath-ticket__hint">
            {L.backportsFailed}
          </p>
        ) : backports.status === 'loading' ? null : backportRows.length === 0 ? (
          <p className="ath-ticket__hint">{L.backportsEmpty}</p>
        ) : (
          <ul className="ath-links__list">
            {backportRows.map((row) => (
              <li key={row.branch} className="ath-links__row ath-code__row">
                <span className="ath-code__ref" translate="no">
                  {row.branch}
                </span>
                <StatePill
                  state={row.state === 'done' ? 'validated' : 'in-progress'}
                  label={L.backportState[row.state]}
                />
                {row.state === 'done' ? (
                  <span className="ath-links__details">
                    {L.backportDone(
                      row.mr ?? '',
                      row.doneAt ? formatDay(row.doneAt.slice(0, 10), locale) : '',
                    )}
                  </span>
                ) : null}
                {row.state === 'pending' && canCancel ? (
                  <span className="ath-links__actions">
                    <Button
                      variant="ghost"
                      size="sm"
                      isDisabled={busy}
                      aria-label={L.backportCancelLabel(row.branch)}
                      onPress={() => setCanceling(row)}
                    >
                      {L.backportCancel}
                    </Button>
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
      {failure ? (
        <p role="alert" className="ath-ticket__field-error">
          {failure}
        </p>
      ) : null}

      <Modal
        role="alertdialog"
        size="sm"
        title={canceling ? L.backportCancelTitle(canceling.branch) : ''}
        closeLabel={L.close}
        isOpen={canceling !== null}
        onOpenChange={(open) => {
          if (!open) setCanceling(null);
        }}
        footer={(close) => (
          <>
            <Button variant="secondary" onPress={close}>
              {L.backportKeep}
            </Button>
            <Button
              variant="danger"
              onPress={() => {
                const target = canceling;
                closing.current = true;
                close();
                if (target) void cancel(target);
              }}
            >
              {L.backportCancelConfirm}
            </Button>
          </>
        )}
      >
        <p>{L.backportCancelText}</p>
      </Modal>
    </div>
  );
}
