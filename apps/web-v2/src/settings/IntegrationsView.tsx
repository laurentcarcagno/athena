import { useMemo, useState } from 'react';
import {
  Button,
  ErrorState,
  Modal,
  Skeleton,
  Table,
  TextArea,
  TextField,
  type TableColumn,
  type TableMessages,
} from '@athena/ui-v2';
import { useT } from '../i18n';
import { notify } from '../shell/toasts';
import { readableOf } from './use-settings';
import { useCodeRepos, useIntegrationWrites } from './use-l66-settings';
import { useInboundWrites } from './use-l69-settings';
import {
  absoluteHookUrl,
  codeRepoImpactOf,
  hookImpactOf,
  rebuildImpactOf,
  type CodeRepoDraft,
  type CodeRepoView,
  type HookKind,
  type HookView,
  type MigrateKeysResultView,
  type RebuildResultView,
} from './l66-model';
import {
  emptyInboundDraft,
  inboundBodyOf,
  inboundImpactOf,
  inboundProblemsOf,
  type InboundCreated,
  type InboundDraft,
} from './l69-model';
import { shortSha } from './l65-model';
import { ImpactPreview } from './StatutsView';
import { useShell } from '../shell/shell-context';
import { hasAny } from '../shell/roles';
import { PLUGIN_RUN_ROLES } from '../plugins/plugin-model';
import { PluginConnectorDialog } from '../plugins/PluginRunDialogs';

/**
 * La section Intégrations de `/p/:p/parametres/integrations` (lot L66, phase J) :
 * - **GitLab** : `POST …/integrations/gitlab` crée (ou fait tourner) le secret du webhook et rend son adresse
 *   (`/hooks/in/gitlab/{org}/{project}`) ; adresse et secret sont affichés **une seule fois** après validation ;
 * - **dépôts** : `GET …/code-repos` (path et branche par défaut, en mono) et `POST …/code-repos` (« Ajouter un dépôt »)
 *   ; en live sans GitLab, la 503 « GitLab non configuré » est dite telle quelle (hors lot, suivi depuis L32) ;
 * - **source d'historique** : `POST …/integrations/history`, même forme (`/hooks/in/history/…`) ;
 * - **reconstruction depuis Git** : `POST …/rebuild` → `{ trackers, artifacts }` (projet vide exigé) ;
 * - **migration des clés** : `POST …/history/migrate-keys` → `{ moved, removed, commit }` ;
 * - **sources entrantes** (L69) : `POST …/inbound-sources` crée une source avec son mappage déclaratif ; l'adresse
 *   d'appel (`/hooks/in/source/{org}/{project}/{name}`) et le secret sont affichés **une seule fois** ;
 * - **connecteurs de plugins** (L83) : « Appeler un connecteur » (`POST …/plugins/:id/connectors/:nom`), ouvert aux rôles
 *   qui créent des tickets, et non au seul `admin` (`plugins/PluginRunDialogs.tsx`).
 *
 * Les autres écritures sont réservées au rôle `admin` (comme l'API). Règle de la phase J : chaque fenêtre affiche
 * l'aperçu d'impact calculé côté client **avant** le bouton « Valider » (B-19, B-22, B-25).
 */
export function IntegrationsView({ project, canWrite }: { project: string; canWrite: boolean }) {
  const t = useT();
  const I = t.settings.integrations;
  const R = t.plugins.run;
  // Connecteurs de plugins (L83) : ouverts aux rôles qui créent des tickets (l'API crée sous l'identité de l'appelant).
  const canRun = hasAny(useShell().roles, PLUGIN_RUN_ROLES);
  const [connectorOpen, setConnectorOpen] = useState(false);
  const repos = useCodeRepos(project);
  const writes = useIntegrationWrites(project, repos.reload);
  const inboundWrites = useInboundWrites(project);
  const [addRepoOpen, setAddRepoOpen] = useState(false);
  const [hookFor, setHookFor] = useState<HookKind | null>(null);
  const [rebuildFor, setRebuildFor] = useState<boolean>(false);
  const [migrateFor, setMigrateFor] = useState<boolean>(false);
  const [inboundOpen, setInboundOpen] = useState<boolean>(false);

  const columns = useMemo<TableColumn<CodeRepoView>[]>(
    () => [
      {
        id: 'path',
        header: I.repos.table.path,
        accessor: (row) => row.path,
        cell: (row) => <span className="ath-settings__mono">{row.path}</span>,
      },
      {
        id: 'branch',
        header: I.repos.table.branch,
        accessor: (row) => row.defaultBranch,
        cell: (row) => <span className="ath-settings__mono">{row.defaultBranch}</span>,
        width: 'sm',
      },
    ],
    [I],
  );

  const messages: TableMessages = I.repos.table.messages;
  const list = repos.state.status === 'ready' ? repos.state.value : null;

  return (
    <section className="ath-settings__section" aria-labelledby="ath-settings-integrations-title">
      <div className="ath-settings__head">
        <h2 className="ath-settings__section-title" id="ath-settings-integrations-title">
          {I.title}
        </h2>
      </div>
      <p className="ath-page__lead">{I.intro(project)}</p>
      {!canWrite ? <p className="ath-settings__muted">{I.readOnly}</p> : null}

      <section className="ath-settings__section" aria-label={I.gitlab.title}>
        <h3 className="ath-settings__subsection">{I.gitlab.title}</h3>
        <p className="ath-settings__muted">{I.gitlab.body}</p>
        {canWrite ? (
          <div className="ath-settings__action">
            <Button variant="primary" onPress={() => setHookFor('gitlab')}>
              {I.gitlab.action}
            </Button>
          </div>
        ) : null}
      </section>

      <section className="ath-settings__section" aria-label={I.repos.title}>
        <div className="ath-settings__head">
          <h3 className="ath-settings__subsection">{I.repos.title}</h3>
          {canWrite ? (
            <Button variant="primary" onPress={() => setAddRepoOpen(true)}>
              {I.repos.add}
            </Button>
          ) : null}
        </div>
        <p className="ath-settings__muted">{I.repos.body}</p>
        {repos.state.status === 'loading' ? (
          <Skeleton label={I.repos.loading} lines={3} />
        ) : repos.state.status === 'error' ? (
          <>
            <ErrorState
              title={I.repos.loadError.title}
              message={repos.state.message}
              retry={{ label: I.repos.loadError.retry, onPress: repos.reload }}
              headingLevel={4}
            />
            <p className="ath-settings__muted">{I.repos.unavailable}</p>
          </>
        ) : list === null || list.length === 0 ? (
          <p className="ath-settings__empty">{I.repos.empty}</p>
        ) : (
          <Table
            label={I.repos.table.tableLabel(project)}
            columns={columns}
            rows={list}
            getRowId={(row) => row.path}
            getRowLabel={(row) => row.path}
            messages={messages}
          />
        )}
      </section>

      <section className="ath-settings__section" aria-label={I.history.title}>
        <h3 className="ath-settings__subsection">{I.history.title}</h3>
        <p className="ath-settings__muted">{I.history.body}</p>
        {canWrite ? (
          <div className="ath-settings__action">
            <Button variant="primary" onPress={() => setHookFor('history')}>
              {I.history.action}
            </Button>
          </div>
        ) : null}
      </section>

      <section className="ath-settings__section" aria-label={I.rebuild.title}>
        <h3 className="ath-settings__subsection">{I.rebuild.title}</h3>
        <p className="ath-settings__muted">{I.rebuild.body}</p>
        {canWrite ? (
          <div className="ath-settings__action">
            <Button variant="danger" onPress={() => setRebuildFor(true)}>
              {I.rebuild.action}
            </Button>
          </div>
        ) : null}
      </section>

      <section className="ath-settings__section" aria-label={I.migrate.title}>
        <h3 className="ath-settings__subsection">{I.migrate.title}</h3>
        <p className="ath-settings__muted">{I.migrate.body}</p>
        {canWrite ? (
          <div className="ath-settings__action">
            <Button variant="secondary" onPress={() => setMigrateFor(true)}>
              {I.migrate.action}
            </Button>
          </div>
        ) : null}
      </section>

      <section className="ath-settings__section" aria-label={I.inbound.title}>
        <h3 className="ath-settings__subsection">{I.inbound.title}</h3>
        <p className="ath-settings__muted">{I.inbound.body}</p>
        {canWrite ? (
          <div className="ath-settings__action">
            <Button variant="primary" onPress={() => setInboundOpen(true)}>
              {I.inbound.add}
            </Button>
          </div>
        ) : null}
      </section>

      <section className="ath-settings__section" aria-label={R.connectors}>
        <h3 className="ath-settings__subsection">{R.connectors}</h3>
        <p className="ath-settings__muted">{R.connectorsBody}</p>
        {canRun ? (
          <div className="ath-settings__action">
            <Button variant="primary" onPress={() => setConnectorOpen(true)}>
              {R.connectorAction}
            </Button>
          </div>
        ) : null}
      </section>
      {canRun ? (
        <PluginConnectorDialog
          isOpen={connectorOpen}
          onOpenChange={setConnectorOpen}
          project={project}
        />
      ) : null}

      {canWrite ? (
        <AddRepoDialog open={addRepoOpen} onOpenChange={setAddRepoOpen} writes={writes} />
      ) : null}
      <HookDialog kind={hookFor} onClose={() => setHookFor(null)} writes={writes} />
      {canWrite ? (
        <RebuildDialog
          open={rebuildFor}
          onOpenChange={setRebuildFor}
          writes={writes}
          project={project}
        />
      ) : null}
      {canWrite ? (
        <MigrateKeysDialog open={migrateFor} onOpenChange={setMigrateFor} writes={writes} />
      ) : null}
      {canWrite ? (
        <InboundDialog
          open={inboundOpen}
          onOpenChange={setInboundOpen}
          project={project}
          writes={inboundWrites}
        />
      ) : null}
    </section>
  );
}

/** `POST …/inbound-sources` (L69) : crée une source entrante, aperçu avant validation, adresse et secret affichés une seule fois. */
function InboundDialog({
  open,
  onOpenChange,
  project,
  writes,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  project: string;
  writes: ReturnType<typeof useInboundWrites>;
}) {
  const t = useT();
  const I = t.settings.integrations;
  const D = I.inbound.dialog;
  const C = I.inbound.created;
  const [draft, setDraft] = useState<InboundDraft>(emptyInboundDraft);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [result, setResult] = useState<InboundCreated | null>(null);

  const problems = inboundProblemsOf(draft);
  const impact = inboundImpactOf(draft, project);

  const submit = async () => {
    const body = inboundBodyOf(draft);
    if (body === null) {
      setFailure(D.failed('formulaire invalide'));
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      const created = await writes.createSource(body);
      setResult(created);
      notify({ message: C.created(draft.name.trim()) });
    } catch (error) {
      setFailure(D.failed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  const close = () => {
    onOpenChange(false);
    setResult(null);
    setFailure(null);
    setDraft(emptyInboundDraft);
  };

  return (
    <Modal
      isOpen={open}
      onOpenChange={(next) => {
        if (!next) close();
      }}
      role="alertdialog"
      size="md"
      title={result !== null ? C.title : D.title}
      closeLabel={result !== null ? C.close : D.cancel}
      footer={(closeModal) =>
        result !== null ? (
          <Button variant="primary" onPress={closeModal}>
            {C.close}
          </Button>
        ) : (
          <>
            <Button variant="secondary" onPress={closeModal}>
              {D.cancel}
            </Button>
            <Button
              variant="primary"
              isPending={pending}
              isDisabled={problems.length > 0 || impact === null}
              onPress={() => void submit()}
            >
              {pending ? D.saving : D.confirm}
            </Button>
          </>
        )
      }
    >
      {result !== null ? (
        <div className="ath-form">
          <div className="ath-settings__hook">
            <div className="ath-settings__hook-row">
              <span className="ath-settings__muted">{C.address} :</span>{' '}
              <span className="ath-settings__mono ath-settings__hook-value">
                {absoluteHookUrl(result.path, window.location.origin)}
              </span>
            </div>
            <div className="ath-settings__hook-row">
              <span className="ath-settings__muted">{C.secret} :</span>{' '}
              <span className="ath-settings__mono ath-settings__hook-value">{result.secret}</span>
            </div>
          </div>
          <p className="ath-settings__impact-note">{C.onceNote}</p>
        </div>
      ) : (
        <div className="ath-form">
          <TextField
            label={D.name}
            hint={D.nameHint}
            mono
            value={draft.name}
            onChange={(name) => setDraft((d) => ({ ...d, name }))}
          />
          <TextArea
            label={D.mapping}
            hint={D.mappingHint}
            mono
            rows={8}
            value={draft.mappingText}
            onChange={(mappingText) => setDraft((d) => ({ ...d, mappingText }))}
          />
          {problems.length > 0 ? (
            <ul className="ath-settings__impact-list" role="alert">
              {problems.map((p) => (
                <li key={p}>{D.problems[p] ?? D.failed('')}</li>
              ))}
            </ul>
          ) : null}
          <ImpactPreview title={I.inbound.impact.title}>
            {impact !== null ? (
              <>
                <p className="ath-settings__mono">{I.inbound.impact.path(impact.path)}</p>
                {impact.action !== null ? <p>{I.inbound.impact.action(impact.action)}</p> : null}
                <p>{I.inbound.impact.once}</p>
                <p className="ath-settings__impact-note">{I.inbound.impact.clientNote}</p>
              </>
            ) : null}
          </ImpactPreview>
          {failure !== null ? (
            <p className="ath-form__error" role="alert">
              {failure}
            </p>
          ) : null}
        </div>
      )}
    </Modal>
  );
}

/** `POST …/code-repos` : relie un dépôt GitLab au projet, aperçu d'impact avant validation. */
function AddRepoDialog({
  open,
  onOpenChange,
  writes,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  writes: ReturnType<typeof useIntegrationWrites>;
}) {
  const t = useT();
  const I = t.settings.integrations;
  const D = I.repos.dialog;
  const [draft, setDraft] = useState<CodeRepoDraft>({ path: '', defaultBranch: '' });
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const impact = codeRepoImpactOf(draft);

  const submit = async () => {
    if (impact === null) {
      setFailure(D.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      await writes.addRepo(draft);
      onOpenChange(false);
      setDraft({ path: '', defaultBranch: '' });
      notify({ message: I.notifications.repoAdded(impact.path) });
    } catch (error) {
      setFailure(D.failed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  return (
    <Modal
      isOpen={open}
      onOpenChange={(next) => {
        if (!next) {
          onOpenChange(false);
          setFailure(null);
        }
      }}
      size="sm"
      title={D.title}
      closeLabel={D.cancel}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {D.cancel}
          </Button>
          <Button
            variant="primary"
            isPending={pending}
            isDisabled={impact === null}
            onPress={() => void submit()}
          >
            {pending ? D.saving : D.confirm}
          </Button>
        </>
      )}
    >
      <div className="ath-form">
        <TextField
          label={D.path}
          hint={D.pathHint}
          mono
          value={draft.path}
          maxLength={200}
          onChange={(path) => setDraft((d) => ({ ...d, path }))}
        />
        <TextField
          label={D.branch}
          hint={D.branchHint}
          mono
          value={draft.defaultBranch}
          maxLength={100}
          onChange={(defaultBranch) => setDraft((d) => ({ ...d, defaultBranch }))}
        />
        <ImpactPreview title={I.impact.title}>
          {impact !== null ? (
            <>
              <p>{I.impact.repo(impact.path, impact.defaultBranch)}</p>
              <p className="ath-settings__impact-note">{I.impact.clientNote}</p>
            </>
          ) : (
            <p className="ath-settings__impact-note">{I.impact.pending}</p>
          )}
        </ImpactPreview>
        {failure !== null ? (
          <p className="ath-form__error" role="alert">
            {failure}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}

/** `POST …/integrations/gitlab|history` : branche le webhook, aperçu avant validation, adresse et secret affichés une seule fois. */
function HookDialog({
  kind,
  onClose,
  writes,
}: {
  kind: HookKind | null;
  onClose: () => void;
  writes: ReturnType<typeof useIntegrationWrites>;
}) {
  const t = useT();
  const I = t.settings.integrations;
  const D = I.hooks.dialog;
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [result, setResult] = useState<HookView | null>(null);

  const open = kind !== null;
  const label = kind === 'gitlab' ? I.gitlab.kind : I.history.kind;
  const impact = kind !== null ? hookImpactOf(kind) : null;

  const submit = async () => {
    if (kind === null) return;
    setPending(true);
    setFailure(null);
    try {
      const hook = await writes.connect(kind);
      setResult(hook);
      notify({
        message: kind === 'gitlab' ? I.notifications.gitlabLinked : I.notifications.historyLinked,
      });
    } catch (error) {
      setFailure(D.failed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  const close = () => {
    onClose();
    setResult(null);
    setFailure(null);
  };

  return (
    <Modal
      isOpen={open}
      onOpenChange={(next) => {
        if (!next) close();
      }}
      role="alertdialog"
      size="md"
      title={kind !== null ? D.title(label) : ''}
      closeLabel={D.cancel}
      footer={(closeModal) =>
        result !== null ? (
          <Button variant="primary" onPress={closeModal}>
            {D.close}
          </Button>
        ) : (
          <>
            <Button variant="secondary" onPress={closeModal}>
              {D.cancel}
            </Button>
            <Button variant="primary" isPending={pending} onPress={() => void submit()}>
              {pending ? D.saving : D.confirm}
            </Button>
          </>
        )
      }
    >
      {result !== null ? (
        <div className="ath-form">
          <p>{D.done}</p>
          <div className="ath-settings__hook">
            <div className="ath-settings__hook-row">
              <span className="ath-settings__muted">{D.address} :</span>{' '}
              <span className="ath-settings__mono ath-settings__hook-value">
                {absoluteHookUrl(result.path, window.location.origin)}
              </span>
            </div>
            <div className="ath-settings__hook-row">
              <span className="ath-settings__muted">{D.secret} :</span>{' '}
              <span className="ath-settings__mono ath-settings__hook-value">{result.secret}</span>
            </div>
          </div>
          <p className="ath-settings__impact-note">{D.onceNote}</p>
        </div>
      ) : (
        <div className="ath-form">
          {impact !== null ? (
            <ImpactPreview title={I.impact.title}>
              <p>{impact.kind === 'gitlab' ? I.impact.gitlab : I.impact.history}</p>
              <p className="ath-settings__impact-note">{I.impact.clientNote}</p>
            </ImpactPreview>
          ) : null}
          {failure !== null ? (
            <p className="ath-form__error" role="alert">
              {failure}
            </p>
          ) : null}
        </div>
      )}
    </Modal>
  );
}

/** `POST …/rebuild` : reconstruit le projet depuis Git, aperçu d'impact avant validation, résultat affiché. */
function RebuildDialog({
  open,
  onOpenChange,
  writes,
  project,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  writes: ReturnType<typeof useIntegrationWrites>;
  project: string;
}) {
  const t = useT();
  const I = t.settings.integrations;
  const D = I.rebuild.dialog;
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [result, setResult] = useState<RebuildResultView | null>(null);

  const impact = rebuildImpactOf(project);

  const submit = async () => {
    setPending(true);
    setFailure(null);
    try {
      const done = await writes.rebuild();
      setResult(done);
      notify({ message: I.notifications.rebuilt(done.trackers, done.artifacts) });
    } catch (error) {
      setFailure(D.failed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  const close = () => {
    onOpenChange(false);
    setResult(null);
    setFailure(null);
  };

  return (
    <Modal
      isOpen={open}
      onOpenChange={(next) => {
        if (!next) close();
      }}
      role="alertdialog"
      size="sm"
      title={D.title}
      closeLabel={D.cancel}
      footer={(closeModal) =>
        result !== null ? (
          <Button variant="primary" onPress={closeModal}>
            {D.close}
          </Button>
        ) : (
          <>
            <Button variant="secondary" onPress={closeModal}>
              {D.cancel}
            </Button>
            <Button variant="danger" isPending={pending} onPress={() => void submit()}>
              {pending ? D.saving : D.confirm}
            </Button>
          </>
        )
      }
    >
      {result !== null ? (
        <div className="ath-form">
          <p>{D.result(result.trackers, result.artifacts)}</p>
        </div>
      ) : (
        <div className="ath-form">
          <ImpactPreview title={I.impact.title}>
            <p>{I.impact.rebuild(impact.project)}</p>
            <p className="ath-settings__impact-note">{I.impact.clientNote}</p>
          </ImpactPreview>
          {failure !== null ? (
            <p className="ath-form__error" role="alert">
              {failure}
            </p>
          ) : null}
        </div>
      )}
    </Modal>
  );
}

/** `POST …/history/migrate-keys` : migre les clés de l'historique, aperçu avant validation, résultat affiché. */
function MigrateKeysDialog({
  open,
  onOpenChange,
  writes,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  writes: ReturnType<typeof useIntegrationWrites>;
}) {
  const t = useT();
  const I = t.settings.integrations;
  const D = I.migrate.dialog;
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [result, setResult] = useState<MigrateKeysResultView | null>(null);

  const submit = async () => {
    setPending(true);
    setFailure(null);
    try {
      const done = await writes.migrateKeys();
      setResult(done);
      notify({ message: I.notifications.migrated(done.moved, done.removed) });
    } catch (error) {
      setFailure(D.failed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  const close = () => {
    onOpenChange(false);
    setResult(null);
    setFailure(null);
  };

  return (
    <Modal
      isOpen={open}
      onOpenChange={(next) => {
        if (!next) close();
      }}
      role="alertdialog"
      size="sm"
      title={D.title}
      closeLabel={D.cancel}
      footer={(closeModal) =>
        result !== null ? (
          <Button variant="primary" onPress={closeModal}>
            {D.close}
          </Button>
        ) : (
          <>
            <Button variant="secondary" onPress={closeModal}>
              {D.cancel}
            </Button>
            <Button variant="primary" isPending={pending} onPress={() => void submit()}>
              {pending ? D.saving : D.confirm}
            </Button>
          </>
        )
      }
    >
      {result !== null ? (
        <div className="ath-form">
          <p>
            {result.commit !== null
              ? D.result(result.moved, result.removed, shortSha(result.commit) ?? result.commit)
              : D.noChange}
          </p>
        </div>
      ) : (
        <div className="ath-form">
          <ImpactPreview title={I.impact.title}>
            <p>{I.impact.migrate}</p>
            <p className="ath-settings__impact-note">{I.impact.clientNote}</p>
          </ImpactPreview>
          {failure !== null ? (
            <p className="ath-form__error" role="alert">
              {failure}
            </p>
          ) : null}
        </div>
      )}
    </Modal>
  );
}
