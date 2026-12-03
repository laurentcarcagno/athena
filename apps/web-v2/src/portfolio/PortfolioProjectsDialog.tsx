import { useEffect, useRef, useState } from 'react';
import { Button, KeyChip, Modal, Select, StatePill, TextArea, TextField } from '@athena/ui-v2';
import { ApiError, errorMessage } from '@athena/web-core';
import { useT } from '../i18n';
import { notify } from '../shell/toasts';
import { HEALTH_TONE, type HealthRow } from './portfolio-model';
import {
  EMPTY_ATTACH,
  HEALTHS,
  PROJECT_KINDS,
  PROJECT_NOTE_MAX,
  PROJECT_PURPOSE_MAX,
  attachBodyOf,
  overrideBodyOf,
  overrideDraftOf,
  type AttachDraft,
  type OverrideDraft,
} from './portfolio-admin-model';
import {
  removePortfolioProject,
  setPortfolioProject,
  useProjectOptions,
} from './use-portfolio-admin';

import '../settings/settings-table.css';
import './portfolio-admin.css';
const readable = (error: unknown) =>
  error instanceof ApiError ? error.readable : errorMessage(error);

type Sub =
  | { kind: 'attach' }
  | { kind: 'override'; row: HealthRow }
  | { kind: 'detach'; row: HealthRow };

/**
 * « Gérer les projets » d'un portefeuille (L79, admin, pmo, pm) : les projets rattachés tels que les lit le tableau
 * de santé (santé affichée, forcée ou calculée, note), avec « Modifier la santé » (forcer une santé avec une note,
 * ou revenir à la santé calculée) et « Retirer » ; « Ajouter un projet » rattache un projet de l'organisation
 * (type livraison ou pilotage, objet). Chaque écriture passe par une fenêtre qui dit son effet avant « Valider ».
 */
export function PortfolioProjectsDialog({
  isOpen,
  onOpenChange,
  portfolioKey,
  name,
  rows,
  total,
  onChanged,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  portfolioKey: string;
  name: string;
  rows: readonly HealthRow[];
  /** Projets rattachés selon l'en-tête (pilotage et projets clos compris). */
  total: number;
  onChanged: () => void;
}) {
  const t = useT();
  const M = t.portfolioAdmin.projects;
  const [sub, setSub] = useState<Sub | null>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const hidden = Math.max(0, total - rows.length);

  return (
    <Modal
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      size="md"
      title={M.title(name)}
      closeLabel={M.close}
      footer={(close) => (
        <Button variant="secondary" onPress={close}>
          {M.close}
        </Button>
      )}
    >
      <div className="ath-portfolio-admin__form">
        <Button
          ref={addButton}
          variant="secondary"
          size="sm"
          className="ath-portfolio-admin__add"
          onPress={() => setSub({ kind: 'attach' })}
        >
          {M.add}
        </Button>
        {rows.length === 0 ? (
          <p className="ath-portfolio-admin__hint">{M.empty}</p>
        ) : (
          <table className="ath-settings-table">
            <caption className="ath-visually-hidden">{M.caption(name)}</caption>
            <thead>
              <tr>
                <th scope="col">{M.columns.project}</th>
                <th scope="col">{M.columns.health}</th>
                <th scope="col">{M.columns.note}</th>
                <th scope="col">
                  <span className="ath-visually-hidden">{M.columns.actions}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key}>
                  <th scope="row" className="ath-settings-table__name">
                    <KeyChip variant="boxed" size="sm">
                      {row.key}
                    </KeyChip>{' '}
                    {row.name}
                  </th>
                  <td>
                    <StatePill
                      state={HEALTH_TONE[row.health]}
                      label={t.portfolios.healthStates[row.health]}
                    />{' '}
                    <span className="ath-settings-table__tag">
                      {row.overridden ? M.forced : M.computed}
                    </span>
                  </td>
                  <td>{row.note || M.none}</td>
                  <td className="ath-settings-table__actions">
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={M.overrideLabel(row.key)}
                      onPress={() => setSub({ kind: 'override', row })}
                    >
                      {M.override}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={M.detachLabel(row.key)}
                      onPress={() => setSub({ kind: 'detach', row })}
                    >
                      {M.detach}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {hidden > 0 ? <p className="ath-portfolio-admin__hint">{M.hidden(hidden)}</p> : null}
      </div>
      <AttachDialog
        isOpen={sub?.kind === 'attach'}
        onClose={() => setSub(null)}
        portfolioKey={portfolioKey}
        attached={rows.map((r) => r.key)}
        onDone={onChanged}
      />
      <OverrideDialog
        row={sub?.kind === 'override' ? sub.row : null}
        onClose={() => setSub(null)}
        portfolioKey={portfolioKey}
        onDone={onChanged}
      />
      <DetachDialog
        row={sub?.kind === 'detach' ? sub.row : null}
        onClose={() => setSub(null)}
        portfolioKey={portfolioKey}
        name={name}
        onDone={() => {
          onChanged();
          // le bouton « Retirer » disparaît avec la ligne : le focus va à « Ajouter un projet »
          requestAnimationFrame(() => addButton.current?.focus());
        }}
      />
    </Modal>
  );
}

/** Une écriture d'une sous-fenêtre : `pending`, refus dit dans la fenêtre, toast et fermeture au succès. */
function useWrite(onClose: () => void, onDone: () => void) {
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const reset = () => {
    setPending(false);
    setFailure(null);
  };
  const run = async (send: () => Promise<unknown>, done: string, failed: (m: string) => string) => {
    if (pending) return;
    setPending(true);
    setFailure(null);
    try {
      await send();
      notify({ message: done });
      onClose();
      onDone();
    } catch (error) {
      setFailure(failed(readable(error)));
      setPending(false);
    }
  };
  return { pending, failure, reset, run };
}

function Failure({ text }: { text: string | null }) {
  return text ? (
    <p role="alert" className="ath-portfolio-admin__error">
      {text}
    </p>
  ) : null;
}

function AttachDialog({
  isOpen,
  onClose,
  portfolioKey,
  attached,
  onDone,
}: {
  isOpen: boolean;
  onClose: () => void;
  portfolioKey: string;
  attached: readonly string[];
  onDone: () => void;
}) {
  const M = useT().portfolioAdmin.projects;
  const options = useProjectOptions(isOpen);
  const [draft, setDraft] = useState<AttachDraft>(EMPTY_ATTACH);
  const write = useWrite(onClose, onDone);
  useEffect(() => {
    if (!isOpen) return;
    setDraft(EMPTY_ATTACH);
    write.reset();
  }, [isOpen]);
  const projects =
    options.status === 'ready' ? options.projects.filter((p) => !attached.includes(p.key)) : [];
  const body = attachBodyOf(draft, attached);
  const set = (patch: Partial<AttachDraft>) => setDraft((d) => ({ ...d, ...patch }));
  return (
    <Modal
      isOpen={isOpen}
      onOpenChange={(open) => !open && onClose()}
      size="sm"
      title={M.attachTitle}
      closeLabel={M.close}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {M.cancel}
          </Button>
          <Button
            variant="primary"
            isPending={write.pending}
            isDisabled={body === null}
            onPress={() =>
              body &&
              void write.run(
                () => setPortfolioProject(portfolioKey, draft.project, body),
                M.attached(draft.project),
                M.failed,
              )
            }
          >
            {M.confirm}
          </Button>
        </>
      )}
    >
      <div className="ath-portfolio-admin__form">
        {options.status === 'error' ? (
          <p role="alert" className="ath-portfolio-admin__error">
            {M.projectsFailed}
          </p>
        ) : options.status === 'ready' && projects.length === 0 ? (
          <p className="ath-portfolio-admin__hint">{M.noProject}</p>
        ) : (
          <Select
            label={M.project}
            placeholder={M.choose}
            options={projects.map((p) => ({ id: p.key, label: `${p.key} · ${p.name}` }))}
            value={draft.project === '' ? null : draft.project}
            onChange={(project) => set({ project })}
            isDisabled={options.status !== 'ready'}
          />
        )}
        <Select
          label={M.kind}
          options={PROJECT_KINDS.map((k) => ({ id: k, label: M.kinds[k] }))}
          value={draft.kind}
          onChange={(kind) => set({ kind: kind === 'pilot' ? 'pilot' : 'delivery' })}
        />
        <TextField
          label={M.purpose}
          hint={M.purposeHint}
          value={draft.purpose}
          maxLength={PROJECT_PURPOSE_MAX}
          onChange={(purpose) => set({ purpose })}
        />
        {body ? (
          <p role="status" className="ath-portfolio-admin__preview">
            {M.previewAttach(draft.project, M.kinds[draft.kind])}
          </p>
        ) : null}
        <Failure text={write.failure} />
      </div>
    </Modal>
  );
}

function OverrideDialog({
  row,
  onClose,
  portfolioKey,
  onDone,
}: {
  row: HealthRow | null;
  onClose: () => void;
  portfolioKey: string;
  onDone: () => void;
}) {
  const t = useT();
  const M = t.portfolioAdmin.projects;
  const states = t.portfolios.healthStates;
  const [draft, setDraft] = useState<OverrideDraft>({ health: 'computed', note: '' });
  const write = useWrite(onClose, onDone);
  useEffect(() => {
    if (!row) return;
    setDraft(overrideDraftOf(row));
    write.reset();
  }, [row]);
  const body = row ? overrideBodyOf(row, draft) : null;
  const needsNote = draft.health !== 'computed' && draft.note.trim() === '';
  return (
    <Modal
      isOpen={row !== null}
      onOpenChange={(open) => !open && onClose()}
      size="sm"
      title={row ? M.overrideTitle(row.key) : ''}
      closeLabel={M.close}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {M.cancel}
          </Button>
          <Button
            variant="primary"
            isPending={write.pending}
            isDisabled={body === null}
            onPress={() =>
              row &&
              body &&
              void write.run(
                () => setPortfolioProject(portfolioKey, row.key, body),
                M.overridden(row.key),
                M.failed,
              )
            }
          >
            {M.confirm}
          </Button>
        </>
      )}
    >
      {row ? (
        <div className="ath-portfolio-admin__form">
          <Select
            label={M.health}
            options={[
              { id: 'computed', label: M.computedOption(states[row.computedHealth]) },
              ...HEALTHS.map((h) => ({ id: h, label: M.forcedOption(states[h]) })),
            ]}
            value={draft.health}
            onChange={(health) =>
              setDraft((d) => ({
                ...d,
                health: (HEALTHS as readonly string[]).includes(health)
                  ? (health as OverrideDraft['health'])
                  : 'computed',
              }))
            }
          />
          <TextArea
            label={M.note}
            rows={3}
            value={draft.note}
            maxLength={PROJECT_NOTE_MAX}
            onChange={(note) => setDraft((d) => ({ ...d, note }))}
            {...(needsNote ? { errorMessage: M.noteRequired } : {})}
          />
          {body ? (
            <p role="status" className="ath-portfolio-admin__preview">
              {body.health === undefined
                ? M.previewNote(row.key)
                : body.health === null
                  ? M.previewComputed(row.key, states[row.computedHealth])
                  : M.previewForced(row.key, states[body.health])}
            </p>
          ) : null}
          <Failure text={write.failure} />
        </div>
      ) : null}
    </Modal>
  );
}

function DetachDialog({
  row,
  onClose,
  portfolioKey,
  name,
  onDone,
}: {
  row: HealthRow | null;
  onClose: () => void;
  portfolioKey: string;
  name: string;
  onDone: () => void;
}) {
  const M = useT().portfolioAdmin.projects;
  const write = useWrite(onClose, onDone);
  useEffect(() => {
    if (row) write.reset();
  }, [row]);
  return (
    <Modal
      role="alertdialog"
      size="sm"
      isOpen={row !== null}
      onOpenChange={(open) => !open && onClose()}
      title={row ? M.detachTitle(row.key) : ''}
      closeLabel={M.close}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {M.cancel}
          </Button>
          <Button
            variant="danger"
            isPending={write.pending}
            onPress={() =>
              row &&
              void write.run(
                () => removePortfolioProject(portfolioKey, row.key),
                M.detached(row.key, name),
                M.failed,
              )
            }
          >
            {M.detachConfirm}
          </Button>
        </>
      )}
    >
      <p>{row ? M.detachText(row.key, name) : ''}</p>
      <Failure text={write.failure} />
    </Modal>
  );
}
