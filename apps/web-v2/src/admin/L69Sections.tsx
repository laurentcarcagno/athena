import { useMemo, useState } from 'react';
import {
  Button,
  Checkbox,
  EmptyState,
  Modal,
  Select,
  StatusPill,
  Switch,
  Table,
  TextArea,
  TextField,
  type SelectOption,
  type TableColumn,
  type TableMessages,
} from '@athena/ui-v2';
import { useT } from '../i18n';
import { notify } from '../shell/toasts';
import { readableOf, useUsers } from '../settings/use-settings';
import {
  ERASE_CONFIRM_WORD,
  EVENT_TYPE_SUGGESTIONS,
  PLUGIN_PERMISSIONS,
  dataExportUrlOf,
  deliveryToneOf,
  eraseBodyOf,
  eraseImpactOf,
  fieldTypeOriginOf,
  parseEventTypes,
  platformHealthOf,
  pluginInstallBodyOf,
  pluginInstallImpactOf,
  pluginInstallProblemsOf,
  pluginToggleImpactOf,
  pluginUninstallImpactOf,
  webhookBodyOf,
  webhookImpactOf,
  webhookProblemsOf,
  replayImpactOf,
  type EraseResult,
  type PluginDraft,
  type PluginView,
  type WebhookCreated,
  type WebhookDelivery,
  type WebhookDraft,
  type WebhookEndpoint,
  emptyPluginDraft,
  emptyWebhookDraft,
} from './l69-model';
import {
  useFieldTypes,
  usePlatformStatus,
  usePluginWrites,
  usePlugins,
  useRgpdWrites,
  useWebhookDeliveries,
  useWebhookWrites,
  useWebhooks,
} from './use-l69-admin';
import { ImpactPreview, RemoveDialog, SectionShell, dialogFooter } from './l67-shared';

/**
 * Les quatre sections de l'Administration livrées en L69 (`/admin/:s`, phase J, dernier lot de la phase) :
 * plugins avec la liste des types de champ (`/admin/plugins`), webhooks sortants avec livraisons et rejeu
 * (`/admin/webhooks`), état de la plateforme en lecture seule (`/admin/etat-de-la-plateforme`) et RGPD
 * (`/admin/rgpd`).
 *
 * Règle de la phase J : chaque modification ouvre une fenêtre qui affiche l'aperçu d'impact calculé côté
 * client (B-19, B-25) **avant** le bouton « Valider » ; les 422/409 de l'API sont dits tels quels. Toutes les
 * écritures sont réservées à `athena-admin` côté serveur (D-36).
 */

// ————————————————————————————————————————————————————————————————————————————
// Plugins (`/admin/plugins`)

export function PluginsView() {
  const t = useT();
  const C = t.admin.l69.common;
  const P = t.admin.l69.plugins;
  const plugins = usePlugins();
  const writes = usePluginWrites(plugins.reload);
  const fieldTypes = useFieldTypes();

  const [installOpen, setInstallOpen] = useState(false);
  const [draft, setDraft] = useState<PluginDraft>(emptyPluginDraft);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [toggleFor, setToggleFor] = useState<{ plugin: PluginView; enable: boolean } | null>(null);
  const [removeFor, setRemoveFor] = useState<PluginView | null>(null);
  const [keepData, setKeepData] = useState(false);

  const list = plugins.state.status === 'ready' ? plugins.state.value : [];
  const messages = C.tableMessages as TableMessages;

  const columns = useMemo<TableColumn<PluginView>[]>(
    () => [
      { id: 'name', header: P.table.name, accessor: (r) => r.name },
      {
        id: 'id',
        header: P.table.id,
        accessor: (r) => r.id,
        kind: 'key',
        cell: (r) => <span className="ath-admin__mono">{r.id}</span>,
      },
      {
        id: 'version',
        header: P.table.version,
        accessor: (r) => r.version,
        kind: 'key',
        cell: (r) => <span className="ath-admin__mono">{r.version}</span>,
      },
      {
        id: 'permissions',
        header: P.table.permissions,
        accessor: (r) => r.permissions.map((p) => P.permissionNames[p] ?? p).join(', '),
        cell: (r) => (
          <span className="ath-admin__muted">
            {r.permissions.map((p) => P.permissionNames[p] ?? p).join(', ')}
          </span>
        ),
      },
      {
        id: 'state',
        header: P.table.state,
        accessor: (r) => (r.enabled ? P.on : P.off),
        width: 'sm',
        sortable: false,
        cell: (r) => (
          <span
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
            }}
          >
            <Switch
              isSelected={r.enabled}
              aria-label={P.switchLabel(r.name, r.enabled)}
              onChange={(next) => {
                setFailure(null);
                setToggleFor({ plugin: r, enable: next });
              }}
            >
              {r.enabled ? P.on : P.off}
            </Switch>
          </span>
        ),
      },
      {
        id: 'actions',
        header: '',
        accessor: (r) => r.id,
        width: 'sm',
        sortable: false,
        cell: (r) => (
          <Button variant="ghost" size="sm" onPress={() => setRemoveFor(r)}>
            {C.removeConfirm}
          </Button>
        ),
      },
    ],
    [P, C],
  );

  const problems = installOpen ? pluginInstallProblemsOf(draft) : [];
  const impact = installOpen ? pluginInstallImpactOf(draft) : null;
  const toggleImpact =
    toggleFor !== null ? pluginToggleImpactOf(toggleFor.plugin, toggleFor.enable) : null;
  const removeImpact = removeFor !== null ? pluginUninstallImpactOf(removeFor, keepData) : null;

  const submitInstall = async () => {
    const body = pluginInstallBodyOf(draft);
    if (body === null) {
      setFailure(C.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      const installed = await writes.install(body);
      setInstallOpen(false);
      setDraft(emptyPluginDraft);
      notify({ message: P.dialog.installed(installed.id, installed.version) });
    } catch (error) {
      setFailure(P.dialog.failed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  const submitToggle = async () => {
    if (toggleFor === null) return;
    setPending(true);
    setFailure(null);
    try {
      await writes.toggle(toggleFor.plugin.id, toggleFor.enable);
      notify({ message: P.toggleDialog.toggled(toggleFor.plugin.name, toggleFor.enable) });
      setToggleFor(null);
    } catch (error) {
      setFailure(C.failed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  const submitRemove = async () => {
    if (removeFor === null) return;
    setPending(true);
    setFailure(null);
    try {
      await writes.uninstall(removeFor.id, keepData);
      notify({ message: P.removeDialog.uninstalled(removeFor.name) });
      setRemoveFor(null);
      setKeepData(false);
    } catch (error) {
      setFailure(C.removeFailed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  const types = fieldTypes.state.status === 'ready' ? fieldTypes.state.value : [];

  return (
    <>
      <SectionShell
        titleId="admin-plugins-title"
        title={P.title}
        intro={P.intro}
        state={plugins.state}
        reload={plugins.reload}
        loadingLabel={C.loading}
        errorTitle={C.loadErrorTitle}
        retryLabel={C.retry}
      >
        <div className="ath-admin__toolbar">
          <Button variant="primary" onPress={() => setInstallOpen(true)}>
            {P.install}
          </Button>
        </div>
        {list.length === 0 ? (
          <EmptyState
            title={P.empty}
            action={{ label: P.install, onPress: () => setInstallOpen(true) }}
          />
        ) : (
          <Table
            label={P.table.label}
            columns={columns}
            rows={list}
            getRowId={(r) => r.id}
            getRowLabel={(r) => r.name}
            messages={messages}
          />
        )}
        <section className="ath-admin__panel" aria-labelledby="admin-field-types-title">
          <h3 className="ath-admin__subsection" id="admin-field-types-title">
            {P.fieldTypes.title}
          </h3>
          <p className="ath-admin__muted">{P.fieldTypes.body}</p>
          {fieldTypes.state.status === 'loading' ? null : types.length === 0 ? (
            <p className="ath-admin__muted">{P.fieldTypes.empty}</p>
          ) : (
            <ul className="ath-admin__chips" aria-label={P.fieldTypes.label}>
              {types.map((name) => (
                <li key={name} className="ath-admin__mono">
                  {name}{' '}
                  <span className="ath-admin__muted">
                    {fieldTypeOriginOf(name) === 'native'
                      ? P.fieldTypes.native
                      : P.fieldTypes.plugin}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </SectionShell>

      {/* Installation : aperçu d'impact avant « Installer » (règle de la phase J). */}
      <Modal
        isOpen={installOpen}
        onOpenChange={(next) => {
          if (!next) setInstallOpen(false);
        }}
        size="md"
        title={P.dialog.title}
        closeLabel={C.cancel}
        footer={(close) =>
          dialogFooter(
            close,
            pending,
            problems.length > 0 || impact === null,
            {
              cancel: C.cancel,
              confirm: P.dialog.confirm,
              saving: P.dialog.saving,
            },
            () => void submitInstall(),
          )
        }
      >
        <div className="ath-admin__stack">
          <TextArea
            label={P.dialog.packageLabel}
            hint={P.dialog.packageHint}
            mono
            rows={8}
            value={draft.raw}
            onChange={(raw) => setDraft((d) => ({ ...d, raw }))}
          />
          <fieldset className="ath-admin__choices">
            <legend>{P.permissionsLegend}</legend>
            {PLUGIN_PERMISSIONS.map((perm) => (
              <Checkbox
                key={perm}
                isSelected={draft.granted.includes(perm)}
                onChange={(on) =>
                  setDraft((d) => ({
                    ...d,
                    granted: on ? [...d.granted, perm] : d.granted.filter((g) => g !== perm),
                  }))
                }
              >
                {P.permissionNames[perm] ?? perm}
              </Checkbox>
            ))}
          </fieldset>
          {problems.length > 0 ? (
            <ul className="ath-admin__impact-list" role="alert">
              {problems.map((p) => (
                <li key={p}>{P.dialog.problems[p] ?? C.invalid}</li>
              ))}
            </ul>
          ) : null}
          <ImpactPreview title={C.impactTitle}>
            {impact !== null ? (
              <>
                <p>
                  {impact.manifest.name} ({impact.manifest.id}) — {impact.manifest.version},{' '}
                  {impact.manifest.publisher}
                </p>
                <p>
                  {P.permissionsLegend} :{' '}
                  {impact.granted.length > 0
                    ? impact.granted.map((g) => P.permissionNames[g] ?? g).join(', ')
                    : '—'}
                </p>
                {impact.manifest.contributes.fieldTypes.length > 0 ? (
                  <p className="ath-admin__mono">
                    {P.fieldTypes.title} : {impact.manifest.contributes.fieldTypes.join(', ')}
                  </p>
                ) : null}
                <p className="ath-admin__impact-note">{C.impactClientNote}</p>
              </>
            ) : null}
          </ImpactPreview>
          {failure !== null ? (
            <p className="ath-form__error" role="alert">
              {failure}
            </p>
          ) : null}
        </div>
      </Modal>

      {/* Activation / désactivation : aperçu avant Valider. */}
      <Modal
        isOpen={toggleFor !== null}
        onOpenChange={(next) => {
          if (!next) setToggleFor(null);
        }}
        role="alertdialog"
        size="sm"
        title={
          toggleFor !== null
            ? toggleFor.enable
              ? P.toggleDialog.titleOn(toggleFor.plugin.name)
              : P.toggleDialog.titleOff(toggleFor.plugin.name)
            : ''
        }
        closeLabel={C.cancel}
        footer={(close) => (
          <>
            <Button variant="secondary" onPress={close}>
              {C.cancel}
            </Button>
            <Button
              variant={toggleFor?.enable === false ? 'danger' : 'primary'}
              isPending={pending}
              onPress={() => void submitToggle()}
            >
              {pending
                ? C.saving
                : toggleFor?.enable
                  ? P.toggleDialog.confirmOn
                  : P.toggleDialog.confirmOff}
            </Button>
          </>
        )}
      >
        <ImpactPreview title={C.impactTitle}>
          {toggleImpact !== null ? (
            <>
              <p>{toggleImpact.enable ? P.toggleDialog.enable : P.toggleDialog.disable}</p>
              <p className="ath-admin__impact-note">{C.impactClientNote}</p>
            </>
          ) : null}
        </ImpactPreview>
        {failure !== null ? (
          <p className="ath-form__error" role="alert">
            {failure}
          </p>
        ) : null}
      </Modal>

      {/* Désinstallation : fenêtre de confirmation avec aperçu. */}
      <RemoveDialog
        open={removeFor !== null}
        title={removeFor !== null ? P.removeDialog.title(removeFor.name) : ''}
        impact={
          <ImpactPreview title={C.impactTitle}>
            {removeImpact !== null ? (
              <>
                <p className="ath-admin__mono">
                  {removeImpact.id} —{' '}
                  {removeImpact.keepData ? P.removeDialog.keepData : P.removeDialog.keepDataHint}
                </p>
                <p className="ath-admin__impact-note">{C.impactClientNote}</p>
              </>
            ) : null}
            <Checkbox isSelected={keepData} onChange={setKeepData}>
              {P.removeDialog.keepData}
            </Checkbox>
            <p className="ath-admin__muted">{P.removeDialog.keepDataHint}</p>
          </ImpactPreview>
        }
        pending={pending}
        failure={failure}
        cancelLabel={C.cancel}
        confirmLabel={P.removeDialog.confirm}
        removingLabel={P.removeDialog.removing}
        onClose={() => {
          setRemoveFor(null);
          setKeepData(false);
          setFailure(null);
        }}
        onConfirm={() => void submitRemove()}
      />
    </>
  );
}

// ————————————————————————————————————————————————————————————————————————————
// Webhooks (`/admin/webhooks`)

export function WebhooksView() {
  const t = useT();
  const C = t.admin.l69.common;
  const W = t.admin.l69.webhooks;
  const webhooks = useWebhooks();
  const [deliveriesOf, setDeliveriesOf] = useState<WebhookEndpoint | null>(null);
  const deliveries = useWebhookDeliveries(deliveriesOf?.id ?? null);
  const writes = useWebhookWrites(webhooks.reload, deliveries.reload);

  const [createOpen, setCreateOpen] = useState(false);
  const [draft, setDraft] = useState<WebhookDraft>(emptyWebhookDraft);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [created, setCreated] = useState<WebhookCreated | null>(null);
  const [replayFor, setReplayFor] = useState<WebhookDelivery | null>(null);

  const list = webhooks.state.status === 'ready' ? webhooks.state.value : [];
  const deliveryList = deliveries.state.status === 'ready' ? deliveries.state.value : [];
  const messages = C.tableMessages as TableMessages;

  const columns = useMemo<TableColumn<WebhookEndpoint>[]>(
    () => [
      {
        id: 'url',
        header: W.table.url,
        accessor: (r) => r.url,
        kind: 'key',
        cell: (r) => <span className="ath-admin__mono">{r.url}</span>,
      },
      {
        id: 'events',
        header: W.table.events,
        accessor: (r) => r.eventTypes.join(', '),
        cell: (r) => <span className="ath-admin__mono">{r.eventTypes.join(', ')}</span>,
      },
      { id: 'description', header: W.table.description, accessor: (r) => r.description },
      {
        id: 'state',
        header: W.table.state,
        accessor: (r) => (r.active ? W.on : W.off),
        width: 'sm',
        cell: (r) => (
          <StatusPill tone={r.active ? 'green' : 'gray'} label={r.active ? W.on : W.off} />
        ),
      },
      {
        id: 'actions',
        header: W.table.actions,
        accessor: (r) => r.id,
        width: 'sm',
        sortable: false,
        cell: (r) => (
          <Button variant="ghost" size="sm" onPress={() => setDeliveriesOf(r)}>
            {W.deliveries(r.url)}
          </Button>
        ),
      },
    ],
    [W],
  );

  const deliveryColumns = useMemo<TableColumn<WebhookDelivery>[]>(
    () => [
      {
        id: 'event',
        header: W.deliveriesTable.event,
        accessor: (r) => r.eventType,
        kind: 'key',
        cell: (r) => <span className="ath-admin__mono">{r.eventType}</span>,
      },
      {
        id: 'status',
        header: W.deliveriesTable.status,
        accessor: (r) => W.status[r.status] ?? r.status,
        width: 'sm',
        cell: (r) => (
          <StatusPill tone={deliveryToneOf(r.status)} label={W.status[r.status] ?? r.status} />
        ),
      },
      {
        id: 'attempts',
        header: W.deliveriesTable.attempts,
        accessor: (r) => r.attempts,
        kind: 'number',
        width: 'sm',
      },
      {
        id: 'lastStatus',
        header: W.deliveriesTable.lastStatus,
        accessor: (r) => r.lastStatus,
        kind: 'number',
        width: 'sm',
      },
      { id: 'lastError', header: W.deliveriesTable.lastError, accessor: (r) => r.lastError ?? '' },
      {
        id: 'actions',
        header: W.deliveriesTable.actions,
        accessor: (r) => r.id,
        width: 'sm',
        sortable: false,
        cell: (r) => (
          <Button variant="ghost" size="sm" onPress={() => setReplayFor(r)}>
            {W.replay}
          </Button>
        ),
      },
    ],
    [W],
  );

  const problems = createOpen ? webhookProblemsOf(draft) : [];
  const impact = createOpen ? webhookImpactOf(draft) : null;
  const replayImpact = replayFor !== null ? replayImpactOf(replayFor) : null;

  const submitCreate = async () => {
    const body = webhookBodyOf(draft);
    if (body === null) {
      setFailure(C.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      const result = await writes.create(body);
      setCreateOpen(false);
      setDraft(emptyWebhookDraft);
      setCreated(result);
      notify({ message: W.created.created });
    } catch (error) {
      setFailure(W.dialog.failed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  const submitReplay = async () => {
    if (replayFor === null) return;
    setPending(true);
    setFailure(null);
    try {
      await writes.replay(replayFor.id);
      notify({ message: W.replayDialog.replayed });
      setReplayFor(null);
    } catch (error) {
      setFailure(W.replayDialog.failed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  return (
    <>
      <SectionShell
        titleId="admin-webhooks-title"
        title={W.title}
        intro={W.intro}
        state={webhooks.state}
        reload={webhooks.reload}
        loadingLabel={C.loading}
        errorTitle={C.loadErrorTitle}
        retryLabel={C.retry}
      >
        <div className="ath-admin__toolbar">
          <Button variant="primary" onPress={() => setCreateOpen(true)}>
            {W.create}
          </Button>
        </div>
        {list.length === 0 ? (
          <EmptyState
            title={W.empty}
            action={{ label: W.create, onPress: () => setCreateOpen(true) }}
          />
        ) : (
          <Table
            label={W.table.label}
            columns={columns}
            rows={list}
            getRowId={(r) => r.id}
            getRowLabel={(r) => r.url}
            messages={messages}
          />
        )}
        {deliveriesOf !== null ? (
          <section className="ath-admin__panel" aria-labelledby="admin-webhook-deliveries-title">
            <div className="ath-admin__head">
              <h3 className="ath-admin__subsection" id="admin-webhook-deliveries-title">
                {W.deliveries(deliveriesOf.url)}
              </h3>
              <Button variant="ghost" size="sm" onPress={() => setDeliveriesOf(null)}>
                {C.close}
              </Button>
            </div>
            {deliveries.state.status === 'loading' ? null : deliveries.state.status === 'error' ? (
              <p className="ath-form__error" role="alert">
                {deliveries.state.message}
              </p>
            ) : deliveryList.length === 0 ? (
              <p className="ath-admin__muted">{W.deliveriesEmpty}</p>
            ) : (
              <Table
                label={W.deliveriesTable.label}
                columns={deliveryColumns}
                rows={deliveryList}
                getRowId={(r) => r.id}
                getRowLabel={(r) => r.eventType}
                messages={messages}
              />
            )}
          </section>
        ) : null}
      </SectionShell>

      {/* Création : aperçu d'impact avant « Créer ». */}
      <Modal
        isOpen={createOpen}
        onOpenChange={(next) => {
          if (!next) setCreateOpen(false);
        }}
        size="md"
        title={W.dialog.title}
        closeLabel={C.cancel}
        footer={(close) =>
          dialogFooter(
            close,
            pending,
            problems.length > 0 || impact === null,
            {
              cancel: C.cancel,
              confirm: W.dialog.confirm,
              saving: W.dialog.saving,
            },
            () => void submitCreate(),
          )
        }
      >
        <div className="ath-admin__stack">
          <TextField
            label={W.dialog.url}
            hint={W.dialog.urlHint}
            type="url"
            mono
            value={draft.url}
            onChange={(url) => setDraft((d) => ({ ...d, url }))}
          />
          <TextField
            label={W.dialog.events}
            hint={`${W.dialog.eventsHint} ${W.dialog.suggestions} ${EVENT_TYPE_SUGGESTIONS.join(', ')}`}
            mono
            value={draft.eventTypes}
            onChange={(eventTypes) => setDraft((d) => ({ ...d, eventTypes }))}
          />
          <TextField
            label={W.dialog.description}
            value={draft.description}
            onChange={(description) => setDraft((d) => ({ ...d, description }))}
          />
          <Checkbox
            isSelected={draft.exportControlOk}
            onChange={(exportControlOk) => setDraft((d) => ({ ...d, exportControlOk }))}
          >
            {W.dialog.exportControlOk}
          </Checkbox>
          {problems.length > 0 ? (
            <ul className="ath-admin__impact-list" role="alert">
              {problems.map((p) => (
                <li key={p}>{W.dialog.problems[p] ?? C.invalid}</li>
              ))}
            </ul>
          ) : null}
          <ImpactPreview title={C.impactTitle}>
            {impact !== null ? (
              <>
                <p className="ath-admin__mono">{impact.url}</p>
                <p className="ath-admin__mono">
                  {parseEventTypes(impact.eventTypes.join(', ')).join(', ')}
                </p>
                {impact.exportControlOk ? <p>{W.dialog.exportControlOk}</p> : null}
                <p className="ath-admin__impact-note">{C.impactClientNote}</p>
              </>
            ) : null}
          </ImpactPreview>
          {failure !== null ? (
            <p className="ath-form__error" role="alert">
              {failure}
            </p>
          ) : null}
        </div>
      </Modal>

      {/* Secret affiché une seule fois après création. */}
      <Modal
        isOpen={created !== null}
        onOpenChange={(next) => {
          if (!next) setCreated(null);
        }}
        size="sm"
        title={W.created.title}
        closeLabel={W.created.close}
        footer={(close) => (
          <Button variant="primary" onPress={close}>
            {W.created.close}
          </Button>
        )}
      >
        <div className="ath-admin__stack">
          <p>
            <strong>{W.created.secret}</strong>
          </p>
          <p className="ath-admin__mono">{created?.secret}</p>
          <p className="ath-admin__muted">{W.created.onceNote}</p>
        </div>
      </Modal>

      {/* Rejeu d'une livraison : aperçu avant « Rejouer ». */}
      <Modal
        isOpen={replayFor !== null}
        onOpenChange={(next) => {
          if (!next) setReplayFor(null);
        }}
        role="alertdialog"
        size="sm"
        title={W.replayDialog.title}
        closeLabel={C.cancel}
        footer={(close) => (
          <>
            <Button variant="secondary" onPress={close}>
              {C.cancel}
            </Button>
            <Button variant="primary" isPending={pending} onPress={() => void submitReplay()}>
              {pending ? W.replayDialog.saving : W.replayDialog.confirm}
            </Button>
          </>
        )}
      >
        <ImpactPreview title={C.impactTitle}>
          {replayImpact !== null ? (
            <p>{W.replayDialog.body(replayImpact.eventType, replayImpact.attempts)}</p>
          ) : null}
        </ImpactPreview>
        {failure !== null ? (
          <p className="ath-form__error" role="alert">
            {failure}
          </p>
        ) : null}
      </Modal>
    </>
  );
}

// ————————————————————————————————————————————————————————————————————————————
// État de la plateforme (`/admin/etat-de-la-plateforme`, lecture seule)

export function EtatView() {
  const t = useT();
  const C = t.admin.l69.common;
  const E = t.admin.l69.etat;
  const status = usePlatformStatus();

  const value = status.state.status === 'ready' ? status.state.value : null;
  const health = value !== null ? platformHealthOf(value) : 'ok';

  return (
    <SectionShell
      titleId="admin-etat-title"
      title={E.title}
      intro={E.intro}
      state={status.state}
      reload={status.reload}
      loadingLabel={E.loading}
      errorTitle={E.loadErrorTitle}
      retryLabel={C.retry}
    >
      <div className="ath-admin__toolbar">
        <StatusPill
          tone={health === 'alert' ? 'red' : health === 'warn' ? 'yellow' : 'green'}
          label={E.health[health] ?? health}
        />
        <Button variant="secondary" onPress={status.reload}>
          {C.refresh}
        </Button>
      </div>
      {value !== null ? (
        <div className="ath-admin__status-grid">
          <section className="ath-admin__panel" aria-label={E.cards.history}>
            <h3 className="ath-admin__subsection">{E.cards.history}</h3>
            <p>
              {value.history.pending > 0
                ? E.history.pending(value.history.pending)
                : E.history.none}
            </p>
            {value.history.oldestMinutes !== null ? (
              <p>{E.history.oldest(value.history.oldestMinutes)}</p>
            ) : null}
            {value.history.reconcileErrors > 0 ? (
              <p>{E.history.reconcileErrors(value.history.reconcileErrors)}</p>
            ) : null}
          </section>
          <section className="ath-admin__panel" aria-label={E.cards.webhooks}>
            <h3 className="ath-admin__subsection">{E.cards.webhooks}</h3>
            <p>{value.webhooks.failed > 0 ? E.webhooks.failed(value.webhooks.failed) : null}</p>
            <p>{value.webhooks.late > 0 ? E.webhooks.late(value.webhooks.late) : null}</p>
            {value.webhooks.failed === 0 && value.webhooks.late === 0 ? (
              <p>{E.webhooks.none}</p>
            ) : null}
          </section>
          <section className="ath-admin__panel" aria-label={E.cards.plugins}>
            <h3 className="ath-admin__subsection">{E.cards.plugins}</h3>
            <p>{E.plugins.installed(value.plugins.installed)}</p>
            {value.plugins.disabled > 0 ? (
              <p>{E.plugins.disabled(value.plugins.disabled)}</p>
            ) : null}
          </section>
          <section className="ath-admin__panel" aria-label={E.cards.tokens}>
            <h3 className="ath-admin__subsection">{E.cards.tokens}</h3>
            <p>
              {value.tokens.expiring > 0 ? E.tokens.expiring(value.tokens.expiring) : E.tokens.none}
            </p>
          </section>
        </div>
      ) : null}
    </SectionShell>
  );
}

// ————————————————————————————————————————————————————————————————————————————
// RGPD (`/admin/rgpd`)

export function RgpdView() {
  const t = useT();
  const C = t.admin.l69.common;
  const R = t.admin.l69.rgpd;
  const users = useUsers();
  const writes = useRgpdWrites();

  const [subject, setSubject] = useState('');
  const [confirm, setConfirm] = useState('');
  const [eraseOpen, setEraseOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [result, setResult] = useState<EraseResult | null>(null);

  const list = users.state.status === 'ready' ? users.state.value : [];
  const chosen = list.find((u) => u.subject === subject) ?? null;
  const options: SelectOption[] = list.map((u) => ({
    id: u.subject,
    label: `${u.displayName} (${u.username})`,
  }));
  const impact = chosen !== null ? eraseImpactOf(chosen) : null;
  const confirmOk = eraseBodyOf(confirm) !== null;

  const submitErase = async () => {
    if (chosen === null) return;
    const body = eraseBodyOf(confirm);
    if (body === null) {
      setFailure(R.eraseDialog.confirmMismatch);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      const erased = await writes.erase(chosen.subject, body);
      setEraseOpen(false);
      setConfirm('');
      setResult(erased);
      notify({ message: R.result.erased });
    } catch (error) {
      setFailure(R.eraseDialog.failed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  return (
    <>
      <section className="ath-admin__section" aria-labelledby="admin-rgpd-title">
        <h2 className="ath-admin__section-title" id="admin-rgpd-title">
          {R.title}
        </h2>
        <p className="ath-page__lead">{R.intro}</p>
        {users.state.status === 'loading' ? (
          <p className="ath-admin__muted">{R.usersLoading}</p>
        ) : users.state.status === 'error' ? (
          <p className="ath-form__error" role="alert">
            {R.usersErrorTitle} {users.state.message}
          </p>
        ) : (
          <Select
            label={R.user.label}
            placeholder={R.user.placeholder}
            options={options}
            value={subject}
            onChange={(v) => {
              setSubject(v);
              setFailure(null);
            }}
          />
        )}
        {chosen !== null ? (
          <div className="ath-admin__stack">
            <p className="ath-admin__muted">{R.exportHint}</p>
            <div className="ath-admin__toolbar">
              {/* Lien brut vers l'API (téléchargement) : pas un lien de routeur, qui préfixerait le basename. */}
              <a
                className="ath-btn ath-btn--secondary"
                href={dataExportUrlOf(chosen.subject)}
                download="athena-donnees-utilisateur.json"
              >
                {R.export}
              </a>
              <Button variant="danger" onPress={() => setEraseOpen(true)}>
                {R.erase}
              </Button>
            </div>
          </div>
        ) : (
          <p className="ath-admin__muted">{R.noUser}</p>
        )}
      </section>

      {/* Effacement : confirmation renforcée (taper « effacer ») + aperçu avant Valider. */}
      <Modal
        isOpen={eraseOpen}
        onOpenChange={(next) => {
          if (!next) {
            setEraseOpen(false);
            setConfirm('');
            setFailure(null);
          }
        }}
        role="alertdialog"
        size="sm"
        title={chosen !== null ? R.eraseDialog.title(chosen.displayName) : ''}
        closeLabel={R.eraseDialog.cancel}
        footer={(close) => (
          <>
            <Button variant="secondary" onPress={close}>
              {R.eraseDialog.cancel}
            </Button>
            <Button
              variant="danger"
              isPending={pending}
              isDisabled={!confirmOk}
              onPress={() => void submitErase()}
            >
              {pending ? R.eraseDialog.saving : R.eraseDialog.confirm}
            </Button>
          </>
        )}
      >
        <div className="ath-admin__stack">
          <ImpactPreview title={C.impactTitle}>
            {impact !== null ? (
              <>
                <p>{R.impact.pseudonymise(impact.displayName)}</p>
                <p>{R.impact.deleted}</p>
                <p>{R.impact.kept}</p>
                <p className="ath-admin__impact-note">{R.impact.self}</p>
              </>
            ) : null}
          </ImpactPreview>
          <p className="ath-admin__muted">
            {R.eraseDialog.confirmLabel}{' '}
            <code className="ath-admin__mono">{ERASE_CONFIRM_WORD}</code>
          </p>
          <TextField
            label={R.eraseDialog.confirmField}
            placeholder={R.eraseDialog.confirmPlaceholder}
            mono
            value={confirm}
            onChange={setConfirm}
            isInvalid={confirm !== '' && !confirmOk}
            {...(confirm !== '' && !confirmOk
              ? { errorMessage: R.eraseDialog.confirmMismatch }
              : {})}
          />
          {failure !== null ? (
            <p className="ath-form__error" role="alert">
              {failure}
            </p>
          ) : null}
        </div>
      </Modal>

      {/* Résultat de l'effacement (pseudonyme retenu, lignes supprimées, jetons révoqués). */}
      <Modal
        isOpen={result !== null}
        onOpenChange={(next) => {
          if (!next) setResult(null);
        }}
        size="sm"
        title={R.result.title}
        closeLabel={R.result.close}
        footer={(close) => (
          <Button variant="primary" onPress={close}>
            {R.result.close}
          </Button>
        )}
      >
        {result !== null ? (
          <div className="ath-admin__stack">
            <p className="ath-admin__mono">{R.result.pseudonym(result.pseudonym)}</p>
            <p>{R.result.deleted(Object.values(result.deleted).reduce((a, b) => a + b, 0))}</p>
            <p>{R.result.tokens(result.tokensRevoked)}</p>
          </div>
        ) : null}
      </Modal>
    </>
  );
}
