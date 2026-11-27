import { useRef, useState } from 'react';
import { Button, KeyChip, StatePill } from '@athena/ui-v2';
import { ApiError, api, errorMessage } from '@athena/web-core';
import { useT } from '../i18n';
import { notify } from '../shell/toasts';
import { BANNER_MAX, suspectCitations, type DocCitation } from './links-model';

const enc = encodeURIComponent;

/** L'acquittement d'une citation de document (`Doc_acknowledge`) : la version actuelle du nœud cité devient la référence, au nom de la personne. */
export interface Acknowledge {
  /** `source:uid` de la citation en cours d'acquittement. */
  busy: string | null;
  failure: string | null;
  run: (citation: DocCitation) => Promise<void>;
}

export const citationId = (citation: Pick<DocCitation, 'source' | 'uid'>): string =>
  `${citation.source}:${citation.uid}`;

export function useAcknowledge(
  project: string,
  ticket: string,
  reload: () => void,
  /** Appelé après un acquittement réussi : la citation (et son bouton) disparaît, le focus doit aller à une cible nommée. */
  onDone?: () => void,
): Acknowledge {
  const t = useT().ticket.citation;
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const sending = useRef(false);
  const run = async (citation: DocCitation) => {
    if (sending.current) return;
    sending.current = true;
    setBusy(citationId(citation));
    setFailure(null);
    try {
      await api(
        'POST',
        `/v1/projects/${enc(project)}/artifacts/${enc(ticket)}/doc-links/${enc(citation.source)}/${enc(citation.uid)}/acknowledge`,
      );
      notify({ message: t.acknowledged(citation.source, citation.uid) });
      reload();
      if (onDone) requestAnimationFrame(() => requestAnimationFrame(onDone));
    } catch (error) {
      setFailure(t.failed(error instanceof ApiError ? error.readable : errorMessage(error)));
    } finally {
      sending.current = false;
      setBusy(null);
    }
  };
  return { busy, failure, run };
}

const sentence = (t: ReturnType<typeof useT>['ticket']['citation'], citation: DocCitation) =>
  citation.orphan
    ? t.gone(citation.source, citation.uid)
    : t.text(citation.source, citation.uid, citation.title);

/**
 * Bandeau « Citation suspecte » (planche Ticket), entre le contenu et les onglets : le document cité a changé depuis que ce ticket le cite.
 * Seul le libellé est de la teinte « suspect », la phrase garde le texte courant et « Acquitter » est un bouton plein (planche Ticket). Il dit quoi, et propose d'acquitter une fois la citation relue. Au-delà de `BANNER_MAX` citations, les autres sont dans l'onglet Liens.
 *
 * L'écart lui-même (« Voir l'écart » de la planche) n'est pas montré : l'API ne rend que le nœud actuel, pas la version qui a été citée (B-16).
 */
export function SuspectBanner({
  citations,
  canWrite,
  acknowledge,
  onShowLinks,
}: {
  citations: readonly DocCitation[];
  canWrite: boolean;
  acknowledge: Acknowledge;
  /** Ouvre l'onglet Liens (les citations au-delà du bandeau). */
  onShowLinks: () => void;
}) {
  const t = useT().ticket.citation;
  const suspects = suspectCitations(citations);
  if (suspects.length === 0) return null;
  const shown = suspects.slice(0, BANNER_MAX);
  const hidden = suspects.length - shown.length;
  return (
    <section aria-label={t.label} className="ath-citation">
      {shown.map((citation) => (
        <div key={citationId(citation)} className="ath-citation__row">
          <strong className="ath-citation__title">{t.title}</strong>
          <span className="ath-citation__text">{sentence(t, citation)}</span>
          {canWrite ? (
            <Button
              variant="primary"
              size="sm"
              isPending={acknowledge.busy === citationId(citation)}
              isDisabled={acknowledge.busy !== null}
              aria-label={t.acknowledgeLabel(citation.source, citation.uid)}
              onPress={() => void acknowledge.run(citation)}
            >
              {t.acknowledge}
            </Button>
          ) : null}
        </div>
      ))}
      {hidden > 0 ? (
        <Button variant="ghost" size="sm" onPress={onShowLinks}>
          {t.more(hidden)}
        </Button>
      ) : null}
      {acknowledge.failure ? (
        <p role="alert" className="ath-ticket__field-error">
          {acknowledge.failure}
        </p>
      ) : null}
    </section>
  );
}

/** Les citations de documents d'un ticket (section de l'onglet Liens), suspectes ou non. */
export function CitationList({
  citations,
  canWrite,
  acknowledge,
}: {
  citations: readonly DocCitation[];
  canWrite: boolean;
  acknowledge: Acknowledge;
}) {
  const t = useT().ticket;
  return (
    <ul className="ath-links__list">
      {citations.map((citation) => (
        <li
          key={citationId(citation)}
          className="ath-links__row"
          data-suspect={citation.suspect ? '' : undefined}
        >
          <span className="ath-links__relation">{citation.source}</span>
          <KeyChip>{citation.uid}</KeyChip>
          <span className="ath-links__title">{citation.title}</span>
          {citation.status ? <span className="ath-links__details">{citation.status}</span> : null}
          {citation.suspect ? <StatePill state="suspect" label={t.linksTab.suspect} /> : null}
          {citation.orphan ? <span className="ath-links__details">{t.linksTab.orphan}</span> : null}
          {citation.suspect && canWrite ? (
            <span className="ath-links__actions">
              <Button
                variant="secondary"
                size="sm"
                isPending={acknowledge.busy === citationId(citation)}
                isDisabled={acknowledge.busy !== null}
                aria-label={t.citation.acknowledgeLabel(citation.source, citation.uid)}
                onPress={() => void acknowledge.run(citation)}
              >
                {t.citation.acknowledge}
              </Button>
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
