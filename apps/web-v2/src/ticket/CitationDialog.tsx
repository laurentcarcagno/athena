import { useEffect, useRef, useState } from 'react';
import { Button, Modal, Radio, RadioGroup, Select, TextField } from '@athena/ui-v2';
import { ApiError, api, errorMessage } from '@athena/web-core';
import { useT } from '../i18n';
import { parseDocuments, type DocSummary } from '../documents/documents-model';
import { useDocSearch } from '../documents/use-documents';
import { notify } from '../shell/toasts';
import { citationBodyOf, citationCandidatesOf, citationDocumentsOf } from './citation-model';
import type { DocCitation } from './links-model';

const enc = encodeURIComponent;

/**
 * « Ajouter une citation » (L78, onglet Liens) : le ticket cite un nœud d'un document indexé (`Integrations_docLink`). On choisit le
 * document, on cherche le nœud (UID ou texte, dans ce document), on le choisit ; un nœud déjà cité reste visible, inactif. La phrase
 * d'aperçu dit la citation avant « Ajouter ». Le refus du serveur est dit dans la fenêtre, qui reste ouverte.
 */
export function CitationDialog({
  isOpen,
  onOpenChange,
  project,
  ticket,
  cited,
  onAdded,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  project: string;
  ticket: string;
  cited: readonly DocCitation[];
  onAdded: () => void;
}) {
  const C = useT().ticket.citationDialog;
  const [documents, setDocuments] = useState<DocSummary[] | null>(null);
  const [documentsFailed, setDocumentsFailed] = useState(false);
  const [docId, setDocId] = useState('');
  const [query, setQuery] = useState('');
  const [uid, setUid] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const sending = useRef(false);
  const { hits, searching, searchError, search } = useDocSearch(project);

  useEffect(() => {
    if (!isOpen) return undefined;
    setQuery('');
    setUid(null);
    setFailure(null);
    setPending(false);
    sending.current = false;
    search('');
    let live = true;
    api<unknown>('GET', `/v1/projects/${enc(project)}/docs`).then(
      (raw) => {
        if (!live) return;
        const list = citationDocumentsOf(parseDocuments(raw));
        setDocuments(list);
        setDocumentsFailed(false);
        setDocId((current) => (list.some((d) => d.id === current) ? current : (list[0]?.id ?? '')));
      },
      () => live && setDocumentsFailed(true),
    );
    return () => {
      live = false;
    };
    // `search` est stable (useCallback sur le projet)
  }, [isOpen, project, search]);

  const document = documents?.find((d) => d.id === docId);
  const candidates = hits && document ? citationCandidatesOf(hits, document.source, cited) : null;
  const chosen = candidates?.find((c) => c.uid === uid && !c.cited);
  const body = citationBodyOf(document, chosen ? chosen.uid : null);

  const runSearch = () => {
    setUid(null);
    if (document) search(query, document.id);
  };

  const submit = async () => {
    if (sending.current || body === null) return;
    sending.current = true;
    setPending(true);
    setFailure(null);
    try {
      await api('POST', `/v1/projects/${enc(project)}/artifacts/${enc(ticket)}/doc-links`, body);
      notify({ message: C.added(ticket, body.uid) });
      onAdded();
      onOpenChange(false);
    } catch (error) {
      setFailure(C.failed(error instanceof ApiError ? error.readable : errorMessage(error)));
      sending.current = false;
      setPending(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      size="md"
      title={C.title(ticket)}
      description={C.description}
      closeLabel={C.close}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {C.cancel}
          </Button>
          <Button
            variant="primary"
            isPending={pending}
            isDisabled={body === null}
            onPress={() => void submit()}
          >
            {C.confirm}
          </Button>
        </>
      )}
    >
      <div className="ath-ticket__link-form">
        {documentsFailed ? (
          <p role="alert" className="ath-ticket__field-error">
            {C.documentsFailed}
          </p>
        ) : documents !== null && documents.length === 0 ? (
          <p className="ath-ticket__hint">{C.noDocuments}</p>
        ) : (
          <>
            <Select
              label={C.document}
              options={(documents ?? []).map((d) => ({ id: d.id, label: d.title }))}
              value={docId === '' ? null : docId}
              onChange={(next) => {
                setDocId(next);
                setUid(null);
                search('');
              }}
              isDisabled={documents === null}
            />
            <form
              className="ath-citation__search"
              role="search"
              aria-label={C.searchLabel}
              onSubmit={(event) => {
                event.preventDefault();
                runSearch();
              }}
            >
              <TextField label={C.query} hint={C.queryHint} value={query} onChange={setQuery} />
              <Button
                variant="secondary"
                type="submit"
                isPending={searching}
                isDisabled={query.trim() === '' || !document}
              >
                {C.search}
              </Button>
            </form>
          </>
        )}
        {searchError ? (
          <p role="alert" className="ath-ticket__field-error">
            {C.searchFailed}
          </p>
        ) : null}
        {candidates !== null && candidates.length === 0 ? (
          <p role="status" className="ath-ticket__hint">
            {C.noHit}
          </p>
        ) : null}
        {candidates !== null && candidates.length > 0 ? (
          <RadioGroup label={C.results(candidates.length)} value={uid} onChange={setUid}>
            {candidates.map((c) => (
              <Radio key={c.uid} value={c.uid} isDisabled={c.cited}>
                <span className="ath-citation__uid" translate="no">
                  {c.uid}
                </span>{' '}
                <span>{c.title || c.snippet}</span>
                {c.cited ? <span className="ath-citation__cited"> {C.alreadyCited}</span> : null}
              </Radio>
            ))}
          </RadioGroup>
        ) : null}
        {body && chosen && document ? (
          <p className="ath-ticket__link-preview" role="status">
            {C.preview(ticket, chosen.uid, chosen.title, document.title)}
          </p>
        ) : null}
        {failure ? (
          <p role="alert" className="ath-ticket__field-error">
            {failure}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
