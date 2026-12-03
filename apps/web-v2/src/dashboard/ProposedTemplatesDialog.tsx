import { useEffect, useState } from 'react';
import { Button, ErrorState, Modal, Radio, RadioGroup, Skeleton } from '@athena/ui-v2';
import { ApiError, api, errorMessage } from '@athena/web-core';
import { useT } from '../i18n';
import { notify } from '../shell/toasts';
import { scopeQueryOf, type DashboardScope } from './dashboard-model';
import {
  canAdd,
  cardsOf,
  readApplyResult,
  readProposed,
  type ApplyMode,
  type ApplyResult,
  type ProposedTemplate,
} from './proposed-model';

type Load =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; templates: ProposedTemplate[] };

/**
 * « Gabarits proposés » (L82) : les gabarits que l'organisation propose pour ce tableau de bord et mes rôles
 * (`GET /v1/me/dashboard/templates`), un gabarit et un mode à choisir — ajouter ses onglets après les miens, ou remplacer tout
 * mon tableau de bord — et la phrase d'aperçu avant « Valider » (`POST …/:clé/apply`). Rien n'est écrit avant « Valider ».
 */
export function ProposedTemplatesDialog({
  isOpen,
  onOpenChange,
  scope,
  namedTabs,
  onApplied,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  scope: DashboardScope;
  /** Mes onglets nommés dans cette portée (hors onglet principal). */
  namedTabs: number;
  onApplied: (result: ApplyResult) => void;
}) {
  const t = useT();
  const P = t.dashboard.proposed;
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [run, setRun] = useState(0);
  const [key, setKey] = useState<string | null>(null);
  const [mode, setMode] = useState<ApplyMode>('add');
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const query = scopeQueryOf(scope);

  useEffect(() => {
    if (!isOpen) return undefined;
    let live = true;
    setLoad({ status: 'loading' });
    setKey(null);
    setMode('add');
    setFailure(null);
    setPending(false);
    api<unknown>('GET', `/v1/me/dashboard/templates${query ? `?${query}` : ''}`).then(
      (raw) => {
        const templates = readProposed(raw);
        if (live) setLoad(templates ? { status: 'ready', templates } : { status: 'error' });
      },
      () => {
        if (live) setLoad({ status: 'error' });
      },
    );
    return () => {
      live = false;
    };
  }, [isOpen, query, run]);

  const templates = load.status === 'ready' ? load.templates : [];
  const chosen = templates.find((x) => x.key === key) ?? null;
  const addAllowed = chosen ? canAdd(chosen, namedTabs) : true;
  const effectiveMode: ApplyMode = addAllowed ? mode : 'replace';

  const submit = async () => {
    if (!chosen || pending) return;
    setPending(true);
    setFailure(null);
    try {
      const raw = await api<unknown>(
        'POST',
        `/v1/me/dashboard/templates/${encodeURIComponent(chosen.key)}/apply${query ? `?${query}` : ''}`,
        { mode: effectiveMode },
      );
      const result = readApplyResult(raw) ?? { mode: effectiveMode, tabs: [], truncated: 0 };
      notify({
        message:
          result.truncated > 0
            ? `${P.applied(chosen.name)} ${P.truncated(result.truncated)}`
            : P.applied(chosen.name),
      });
      onOpenChange(false);
      onApplied(result);
    } catch (error) {
      setFailure(P.failed(error instanceof ApiError ? error.readable : errorMessage(error)));
      setPending(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      size="md"
      title={P.title}
      description={P.description}
      closeLabel={P.cancel}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {P.cancel}
          </Button>
          <Button
            variant="primary"
            isPending={pending}
            isDisabled={chosen === null}
            onPress={() => void submit()}
          >
            {P.confirm}
          </Button>
        </>
      )}
    >
      {load.status === 'loading' ? (
        <Skeleton label={P.loading} lines={4} />
      ) : load.status === 'error' ? (
        <ErrorState
          title={P.loadError}
          retry={{ label: P.retry, onPress: () => setRun((n) => n + 1) }}
          headingLevel={3}
        />
      ) : templates.length === 0 ? (
        <p className="ath-dashboard__hint">{P.none}</p>
      ) : (
        <div className="ath-form">
          <RadioGroup label={P.template} value={key ?? ''} onChange={(v) => setKey(v)}>
            {templates.map((x) => (
              <Radio key={x.key} value={x.key}>
                {P.option(x.name, x.tabs.length, cardsOf(x))}
              </Radio>
            ))}
          </RadioGroup>
          {chosen && chosen.description !== '' ? (
            <p className="ath-dashboard__hint">{chosen.description}</p>
          ) : null}
          <RadioGroup
            label={P.mode}
            value={effectiveMode}
            onChange={(v) => setMode(v === 'replace' ? 'replace' : 'add')}
          >
            <Radio value="add" isDisabled={!addAllowed}>
              {P.modes.add}
            </Radio>
            <Radio value="replace">{P.modes.replace}</Radio>
          </RadioGroup>
          {chosen && !addAllowed ? <p className="ath-dashboard__hint">{P.addFull}</p> : null}
          {chosen ? (
            <p role="status" className="ath-dashboard__hint">
              {effectiveMode === 'add'
                ? P.previewAdd(chosen.name, chosen.tabs.length, cardsOf(chosen))
                : P.previewReplace(chosen.name, chosen.tabs.length, namedTabs + 1)}
            </p>
          ) : null}
          {failure ? (
            <p role="alert" className="ath-dashboard__hint">
              {failure}
            </p>
          ) : null}
        </div>
      )}
    </Modal>
  );
}
