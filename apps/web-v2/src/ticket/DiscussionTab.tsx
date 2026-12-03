import {
  useContext,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import {
  Avatar,
  Button,
  MarkdownEditor,
  MarkdownView,
  Modal,
  Skeleton,
  type Mentionable,
  type TicketSuggestion,
} from '@athena/ui-v2';
import { ApiError, api, errorMessage, upload } from '@athena/web-core';
import { useLocale, useT } from '../i18n';
import { pageOf } from '../shell/drawer/ticket-param';
import { notify } from '../shell/toasts';
import { relativeTime } from './format';
import {
  MAX_FILE_BYTES,
  MAX_PER_TICKET,
  downloadOf,
  formatBytes,
  previewableOf,
  quotaOf,
  type Attachment,
} from './discussion-model';
import type { TicketDiscussion } from './use-ticket-discussion';
import { MentionSearchContext } from './use-mention-search';

const enc = encodeURIComponent;

/**
 * L'onglet Discussion d'un ticket (planche Ticket : « Discussion 3 ») : le fil de commentaires et les pièces jointes. Un commentaire
 * est du Markdown (`Core_addComment`) : « @ » mentionne une personne du projet, une clé de ticket le cite — l'éditeur propose les
 * membres du projet et les tickets du projet, et le rendu met en forme le texte, les mentions et les clés. Les pièces jointes
 * (`Attachment_*`) s'envoient une par une, dans les quotas affichés (50 par ticket, 25 Mo par fichier), se téléchargent toujours en
 * téléchargement, se suppriment avec confirmation (irréversible), et un fichier texte a un aperçu rendu en Markdown dans la fiche.
 *
 * Commentaires et pièces jointes n'écrivent pas le ticket : ils restent possibles quand une autre personne tient le verrou d'édition
 * (`canAct` = rôle d'écriture seul).
 */
export interface DiscussionTabProps {
  project: string;
  ticketKey: string;
  discussion: TicketDiscussion;
  /** Personnes du projet, proposées après « @ » et reconnues dans le rendu. */
  mentionables: readonly Mentionable[];
  /** Tickets du projet, proposés quand on tape une clé. */
  tickets: readonly TicketSuggestion[];
  /** Rôle d'écriture (les commentaires et pièces jointes ne sont pas des écritures du ticket : pas de verrou). */
  canAct: boolean;
}

export function DiscussionTab({
  project,
  ticketKey,
  discussion,
  mentionables,
  tickets,
  canAct,
}: DiscussionTabProps) {
  const t = useT().ticket;
  const L = t.discussionTab;
  const locale = useLocale();
  const editorMessages = t.fields.editor;
  // Les personnes à mentionner cherchées pour ce ticket (L85), sinon la liste `mentionables`.
  const mentionSearch = useContext(MentionSearchContext);
  const base = `/v1/projects/${enc(project)}/artifacts/${enc(ticketKey)}`;

  // — composer
  const [draft, setDraft] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const sending = useRef(false);
  const composerBox = useRef<HTMLDivElement>(null);
  const focusComposer = () => composerBox.current?.querySelector<HTMLElement>('textarea')?.focus();

  const publish = async () => {
    if (sending.current) return;
    const body = draft.trim();
    if (body === '') return;
    sending.current = true;
    setPublishing(true);
    setPublishError(null);
    try {
      await api('POST', `${base}/comments`, { body });
      notify({ message: L.published });
      setDraft('');
      discussion.noteOwn('comment'); // l'événement du flux qui suit cet envoi est le nôtre : pas d'annonce `status`
      discussion.reload();
      focusComposer();
    } catch (error) {
      // la saisie est gardée : on ne la vide pas, la personne peut réessayer
      setPublishError(
        L.publishFailed(error instanceof ApiError ? error.readable : errorMessage(error)),
      );
    } finally {
      sending.current = false;
      setPublishing(false);
    }
  };
  const onComposerKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void publish();
    }
  };
  const onFormSubmit = (event: FormEvent) => {
    event.preventDefault();
    void publish();
  };

  // — pièces jointes
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<Attachment | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [preview, setPreview] = useState<
    { status: 'loading' } | { status: 'error' } | { status: 'ready'; text: string }
  >({ status: 'loading' });
  const attachmentsBox = useRef<HTMLUListElement>(null);
  const wantFocusList = useRef(false);

  const quota =
    discussion.attachments.status === 'ready'
      ? quotaOf(discussion.attachments.rows)
      : { count: 0, full: false };

  const onFileChosen = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setUploadError(null);
    if (file.size > MAX_FILE_BYTES) {
      setUploadError(L.fileTooLarge(formatBytes(MAX_FILE_BYTES, locale)));
      return;
    }
    if (quota.full) {
      setUploadError(L.quotaFull(MAX_PER_TICKET));
      return;
    }
    setUploading(true);
    try {
      await upload(`${base}/attachments`, file);
      notify({ message: L.uploaded(file.name) });
      discussion.noteOwn('attachment');
      discussion.reload();
    } catch (error) {
      setUploadError(
        L.uploadFailed(error instanceof ApiError ? error.readable : errorMessage(error)),
      );
    } finally {
      setUploading(false);
    }
  };

  const remove = async (att: Attachment) => {
    setRemoveError(null);
    try {
      await api('DELETE', `${base}/attachments/${enc(att.id)}`);
      notify({ message: L.removed(att.name) });
      if (previewId === att.id) setPreviewId(null);
      wantFocusList.current = true;
      discussion.noteOwn('attachment');
      discussion.reload();
    } catch (error) {
      setRemoveError(
        L.removeFailed(error instanceof ApiError ? error.readable : errorMessage(error)),
      );
    }
  };

  // Après une suppression, la ligne disparaît à la relecture : le focus va à la liste nommée, mais seulement s'il se serait perdu.
  useEffect(() => {
    if (!wantFocusList.current) return;
    wantFocusList.current = false;
    const active = document.activeElement;
    const lost =
      active === null ||
      active === document.body ||
      attachmentsBox.current?.contains(active) === true;
    if (lost && attachmentsBox.current) attachmentsBox.current.focus();
  }, [discussion.attachments]);

  // L'aperçu d'un fichier texte se lit à la demande et se rend en Markdown (« aperçu marqué »).
  useEffect(() => {
    if (previewId === null) return undefined;
    let live = true;
    setPreview({ status: 'loading' });
    fetch(downloadOf(project, ticketKey, previewId), { credentials: 'include' })
      .then((response) => {
        if (!response.ok) throw new Error(String(response.status));
        return response.text();
      })
      .then((text) => live && setPreview({ status: 'ready', text }))
      .catch(() => live && setPreview({ status: 'error' }));
    return () => {
      live = false;
    };
  }, [previewId, project, ticketKey]);

  const { comments, attachments } = discussion;
  const busy = comments.status === 'loading' || attachments.status === 'loading';
  const failed = comments.status === 'error' || attachments.status === 'error';
  const commentRows = comments.status === 'ready' ? comments.rows : [];
  const attachmentRows = attachments.status === 'ready' ? attachments.rows : [];
  const ticketHref = (key: string) => pageOf(key) ?? '/';

  return (
    <div className="ath-discussion">
      {canAct ? (
        <form
          className="ath-discussion__form"
          aria-label={L.formLabel}
          onSubmit={onFormSubmit}
          noValidate
        >
          <div ref={composerBox} onKeyDown={onComposerKeyDown}>
            <MarkdownEditor
              label={L.composerLabel}
              value={draft}
              onChange={(next) => {
                setDraft(next);
                setPublishError(null);
              }}
              rows={4}
              hint={L.composerHint}
              messages={editorMessages}
              mentionables={mentionables}
              {...(mentionSearch ? { mentionSearch } : {})}
              tickets={tickets}
              ticketHref={ticketHref}
            />
          </div>
          <Button
            variant="primary"
            type="submit"
            isPending={publishing}
            isDisabled={draft.trim() === ''}
          >
            {publishing ? L.publishing : L.publish}
          </Button>
          {publishError ? (
            <p role="alert" className="ath-ticket__field-error ath-discussion__error">
              {publishError}
            </p>
          ) : null}
        </form>
      ) : null}

      {busy ? (
        <Skeleton label={L.loading} lines={3} />
      ) : failed ? (
        <div role="alert" className="ath-ticket__notice ath-ticket__notice--error">
          <p>
            {L.failed(
              comments.status === 'error'
                ? comments.message
                : attachments.status === 'error'
                  ? attachments.message
                  : '',
            )}
          </p>
          <Button variant="secondary" size="sm" onPress={discussion.reload}>
            {L.retry}
          </Button>
        </div>
      ) : (
        <>
          {commentRows.length === 0 ? (
            <p className="ath-ticket__hint">{canAct ? L.emptyWrite : L.empty}</p>
          ) : (
            <ul className="ath-discussion__comments" aria-label={L.commentsLabel}>
              {commentRows.map((comment) => (
                <li key={comment.id} className="ath-discussion__comment">
                  <div className="ath-discussion__head">
                    <Avatar name={comment.authorName || comment.author} size="sm" />
                    <strong className="ath-discussion__author">
                      {comment.authorName || comment.author}
                    </strong>
                    <span className="ath-discussion__when">
                      {comment.createdAt
                        ? relativeTime(comment.createdAt, locale, Date.now(), t.meta.justNow)
                        : ''}
                    </span>
                  </div>
                  <MarkdownView
                    source={comment.body}
                    mentionables={mentionables}
                    ticketHref={ticketHref}
                  />
                </li>
              ))}
            </ul>
          )}

          <section className="ath-discussion__attachments" aria-label={L.attachmentsTitle}>
            <div className="ath-discussion__attachments-head">
              <h3 className="ath-discussion__title">{L.attachmentsTitle}</h3>
              <span className="ath-discussion__quota">
                {L.quota(quota.count, MAX_PER_TICKET, formatBytes(MAX_FILE_BYTES, locale))}
              </span>
              {canAct ? (
                <>
                  <input
                    ref={fileInput}
                    type="file"
                    className="ath-visually-hidden"
                    aria-hidden="true"
                    tabIndex={-1}
                    onChange={(event) => void onFileChosen(event)}
                  />
                  <Button
                    variant="secondary"
                    size="sm"
                    isPending={uploading}
                    isDisabled={quota.full}
                    aria-label={L.uploadLabel}
                    onPress={() => fileInput.current?.click()}
                  >
                    {uploading ? L.uploading : L.upload}
                  </Button>
                </>
              ) : null}
            </div>
            {uploadError ? (
              <p role="alert" className="ath-ticket__field-error">
                {uploadError}
              </p>
            ) : null}
            {attachmentRows.length === 0 ? (
              <p className="ath-ticket__hint">{L.attachmentsEmpty}</p>
            ) : (
              <ul
                ref={attachmentsBox}
                tabIndex={-1}
                className="ath-links__list ath-discussion__list"
                aria-label={L.attachmentsLabel}
              >
                {attachmentRows.map((att) => (
                  <li key={att.id} className="ath-links__row ath-discussion__file">
                    <a
                      className="ath-discussion__name"
                      href={downloadOf(project, ticketKey, att.id)}
                      download={att.name}
                      aria-label={L.downloadLabel(att.name)}
                    >
                      {att.name}
                    </a>
                    <span className="ath-links__details">
                      {formatBytes(att.size, locale)}
                      {att.createdAt
                        ? ` · ${relativeTime(att.createdAt, locale, Date.now(), t.meta.justNow)}`
                        : ''}
                    </span>
                    <span className="ath-links__actions">
                      {previewableOf(att) ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-expanded={previewId === att.id}
                          aria-label={
                            previewId === att.id ? L.hidePreview : L.previewLabel(att.name)
                          }
                          onPress={() =>
                            setPreviewId((current) => (current === att.id ? null : att.id))
                          }
                        >
                          {L.preview}
                        </Button>
                      ) : null}
                      {canAct ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={L.removeLabel(att.name)}
                          onPress={() => setRemoving(att)}
                        >
                          {L.remove}
                        </Button>
                      ) : null}
                    </span>
                    {previewId === att.id ? (
                      <div className="ath-discussion__preview">
                        {preview.status === 'loading' ? (
                          <p role="status" className="ath-ticket__hint">
                            {L.previewLoading}
                          </p>
                        ) : preview.status === 'error' ? (
                          <p role="alert" className="ath-ticket__field-error">
                            {L.previewFailed}
                          </p>
                        ) : preview.text.trim() === '' ? (
                          <p className="ath-ticket__hint">{L.previewEmpty}</p>
                        ) : (
                          <MarkdownView
                            source={preview.text}
                            mentionables={mentionables}
                            ticketHref={ticketHref}
                          />
                        )}
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
            {removeError ? (
              <p role="alert" className="ath-ticket__field-error">
                {removeError}
              </p>
            ) : null}
          </section>
        </>
      )}

      <Modal
        role="alertdialog"
        size="sm"
        title={removing ? L.removeTitle(removing.name) : ''}
        closeLabel={L.close}
        isOpen={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
        footer={(close) => (
          <>
            <Button variant="secondary" onPress={close}>
              {L.removeCancel}
            </Button>
            <Button
              variant="danger"
              onPress={() => {
                const target = removing;
                close();
                if (target) void remove(target);
              }}
            >
              {L.removeConfirm}
            </Button>
          </>
        )}
      >
        <p>{L.removeText}</p>
      </Modal>
    </div>
  );
}
