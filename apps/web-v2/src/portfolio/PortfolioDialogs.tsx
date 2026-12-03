import { useEffect, useRef, useState } from 'react';
import { Button, Modal, Select, TextArea, TextField } from '@athena/ui-v2';
import { ApiError, errorMessage } from '@athena/web-core';
import { useT } from '../i18n';
import { notify } from '../shell/toasts';
import { useUsers } from '../settings/use-settings';
import type { UserView } from '../settings/settings-model';
import {
  EMPTY_PORTFOLIO_DRAFT,
  PORTFOLIO_DESCRIPTION_MAX,
  PORTFOLIO_NAME_MAX,
  normalizePortfolioKey,
  portfolioCreateBodyOf,
  portfolioPatchOf,
  portfolioProblems,
  type PortfolioCurrent,
  type PortfolioDraft,
} from './portfolio-admin-model';
import { createPortfolio, removePortfolio, updatePortfolio } from './use-portfolio-admin';

import './portfolio-admin.css';
const readable = (error: unknown) =>
  error instanceof ApiError ? error.readable : errorMessage(error);

/** Le sujet du responsable affiché par l'en-tête (son nom), retrouvé parmi les comptes ; `''` si inconnu. */
export const ownerSubjectOf = (users: readonly UserView[], owner: string | null): string =>
  owner === null
    ? ''
    : (users.find((u) => u.displayName === owner || u.username === owner || u.subject === owner)
        ?.subject ?? '');

/**
 * Créer (L79) ou modifier un portefeuille : clé (création seulement, mise en forme et contrôlée comme l'API), nom,
 * description, responsable choisi parmi les comptes. La phrase d'aperçu dit ce qui sera créé ou changé avant « Valider ».
 */
export function PortfolioFormDialog({
  mode,
  isOpen,
  onOpenChange,
  taken,
  current,
  portfolioKey,
  onDone,
}: {
  mode: 'create' | 'edit';
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  /** Clés des portefeuilles connus (création). */
  taken?: readonly string[];
  /** Le portefeuille actuel (modification) : nom, description, nom du responsable. */
  current?: { name: string; description: string; owner: string | null };
  portfolioKey?: string;
  /** Après l'écriture : la clé du portefeuille créé ou modifié. */
  onDone: (key: string) => void;
}) {
  const F = useT().portfolioAdmin.form;
  const users = useUsers(isOpen);
  const list = users.state.status === 'ready' ? users.state.value : [];
  const [draft, setDraft] = useState<PortfolioDraft>(EMPTY_PORTFOLIO_DRAFT);
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const sending = useRef(false);

  const initialOwner = current ? ownerSubjectOf(list, current.owner) : '';
  useEffect(() => {
    if (!isOpen) return;
    setDraft(
      current
        ? {
            key: portfolioKey ?? '',
            name: current.name,
            description: current.description,
            owner: initialOwner,
          }
        : EMPTY_PORTFOLIO_DRAFT,
    );
    setFailure(null);
    setPending(false);
    sending.current = false;
    // le responsable se retrouve quand les comptes sont lus
  }, [isOpen, initialOwner]);

  const set = (patch: Partial<PortfolioDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const before: PortfolioCurrent = {
    name: current?.name ?? '',
    description: current?.description ?? '',
    owner: initialOwner,
  };
  const problems = portfolioProblems(draft, mode === 'create' ? (taken ?? []) : null);
  const createBody = mode === 'create' ? portfolioCreateBodyOf(draft, taken ?? []) : null;
  const patch = mode === 'edit' ? portfolioPatchOf(before, draft) : null;
  const nameOf = (subject: string | null | undefined) =>
    subject ? (list.find((u) => u.subject === subject)?.displayName ?? subject) : F.noOwner;
  const typedKey = normalizePortfolioKey(draft.key);
  const touched = draft.name !== '' || draft.key !== '';

  const preview: string[] =
    mode === 'create'
      ? createBody
        ? [
            F.previewCreate(createBody.name, createBody.key),
            F.previewOwner(nameOf(createBody.owner)),
          ]
        : []
      : patch
        ? [
            ...(patch.name !== undefined ? [F.changed(F.name, before.name, patch.name)] : []),
            ...(patch.description !== undefined
              ? [
                  F.changed(
                    F.description,
                    before.description || F.empty,
                    patch.description || F.empty,
                  ),
                ]
              : []),
            ...(patch.owner !== undefined
              ? [F.changed(F.owner, nameOf(before.owner), nameOf(patch.owner))]
              : []),
          ]
        : [];

  const submit = async () => {
    if (sending.current) return;
    const key = mode === 'create' ? createBody?.key : portfolioKey;
    if (!key || (mode === 'create' ? createBody === null : patch === null)) return;
    sending.current = true;
    setPending(true);
    setFailure(null);
    try {
      if (mode === 'create' && createBody) await createPortfolio(createBody);
      if (mode === 'edit' && patch) await updatePortfolio(key, patch);
      notify({
        message: mode === 'create' ? F.created(draft.name.trim()) : F.saved(draft.name.trim()),
      });
      onOpenChange(false);
      onDone(key);
    } catch (error) {
      setFailure(F.failed(readable(error)));
      sending.current = false;
      setPending(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      size="md"
      title={mode === 'create' ? F.createTitle : F.editTitle(current?.name ?? '')}
      closeLabel={F.close}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {F.cancel}
          </Button>
          <Button
            variant="primary"
            isPending={pending}
            isDisabled={mode === 'create' ? createBody === null : patch === null}
            onPress={() => void submit()}
          >
            {F.confirm}
          </Button>
        </>
      )}
    >
      <div className="ath-portfolio-admin__form">
        {mode === 'create' ? (
          <TextField
            label={F.key}
            hint={typedKey !== '' && typedKey !== draft.key ? F.keyNormalized(typedKey) : F.keyHint}
            value={draft.key}
            onChange={(key) => set({ key })}
            mono
            {...(touched && problems.includes('key') ? { errorMessage: F.problems.key } : {})}
            {...(problems.includes('keyTaken')
              ? { errorMessage: F.problems.keyTaken(typedKey) }
              : {})}
          />
        ) : null}
        <TextField
          label={F.name}
          value={draft.name}
          maxLength={PORTFOLIO_NAME_MAX}
          onChange={(name) => set({ name })}
          {...(touched && problems.includes('name') ? { errorMessage: F.problems.name } : {})}
        />
        <TextArea
          label={F.description}
          rows={3}
          value={draft.description}
          maxLength={PORTFOLIO_DESCRIPTION_MAX}
          onChange={(description) => set({ description })}
        />
        <Select
          label={F.owner}
          options={[
            { id: '', label: F.noOwner },
            ...list.map((u) => ({ id: u.subject, label: `${u.displayName} (${u.username})` })),
          ]}
          value={draft.owner}
          onChange={(owner) => set({ owner })}
          isDisabled={users.state.status !== 'ready'}
          {...(users.state.status === 'error' ? { hint: F.usersFailed } : {})}
        />
        {preview.length > 0 ? (
          <div role="status" className="ath-portfolio-admin__preview">
            {preview.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
        ) : null}
        {failure ? (
          <p role="alert" className="ath-portfolio-admin__error">
            {failure}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}

/**
 * Supprimer un portefeuille (L79) : confirmation (`alertdialog`) qui dit ce qui disparaît (le portefeuille, ses
 * instantanés, revues, décisions et scénarios) et ce qui reste (les projets, seulement détachés).
 */
export function RemovePortfolioDialog({
  isOpen,
  onOpenChange,
  portfolioKey,
  name,
  projects,
  onRemoved,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  portfolioKey: string;
  name: string;
  projects: number;
  onRemoved: () => void;
}) {
  const R = useT().portfolioAdmin.remove;
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  useEffect(() => {
    if (isOpen) {
      setFailure(null);
      setPending(false);
    }
  }, [isOpen]);
  const submit = async () => {
    if (pending) return;
    setPending(true);
    setFailure(null);
    try {
      await removePortfolio(portfolioKey);
      notify({ message: R.done(name) });
      onOpenChange(false);
      onRemoved();
    } catch (error) {
      setFailure(R.failed(readable(error)));
      setPending(false);
    }
  };
  return (
    <Modal
      role="alertdialog"
      size="sm"
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={R.title(name)}
      closeLabel={R.close}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {R.cancel}
          </Button>
          <Button variant="danger" isPending={pending} onPress={() => void submit()}>
            {R.confirm}
          </Button>
        </>
      )}
    >
      <ul className="ath-portfolio-admin__impact">
        <li>{R.projects(projects)}</li>
        <li>{R.owned}</li>
        <li>{R.permanent}</li>
      </ul>
      {failure ? (
        <p role="alert" className="ath-portfolio-admin__error">
          {failure}
        </p>
      ) : null}
    </Modal>
  );
}
