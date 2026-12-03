import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Modal, TextArea, TextField } from '@athena/ui-v2';
import { ApiError, api, errorMessage } from '@athena/web-core';
import { useT } from '../i18n';
import { notify } from '../shell/toasts';
import {
  NAME_RE,
  connectorBodyOf,
  knownPluginsOf,
  projectOfKey,
  readCreated,
  readPluginModel,
  type PluginModel,
} from './plugin-model';
import { usePluginWidgets } from './PluginCards';
import { PluginModelView } from './PluginModelView';
import './plugins.css';

const enc = encodeURIComponent;

/** Les champs « plugin » et « nom » communs aux deux fenêtres ; les plugins connus (ceux qui déclarent une carte) sont rappelés. */
function NameFields({
  plugin,
  name,
  nameLabel,
  onPlugin,
  onName,
  known,
}: {
  plugin: string;
  name: string;
  nameLabel: string;
  onPlugin: (v: string) => void;
  onName: (v: string) => void;
  known: string[];
}) {
  const t = useT();
  const P = t.plugins.run;
  return (
    <>
      <TextField
        label={P.plugin}
        value={plugin}
        mono
        maxLength={100}
        hint={known.length > 0 ? P.known(known.join(', ')) : P.unknown}
        onChange={onPlugin}
        {...(plugin !== '' && !NAME_RE.test(plugin.trim()) ? { errorMessage: P.invalid } : {})}
      />
      <TextField
        label={nameLabel}
        value={name}
        mono
        maxLength={100}
        hint={P.nameHint}
        onChange={onName}
        {...(name !== '' && !NAME_RE.test(name.trim()) ? { errorMessage: P.invalid } : {})}
      />
    </>
  );
}

/**
 * « Action de plugin » de la fiche ticket (L83) : le plugin et le nom de l'action se saisissent (l'API ne liste pas les actions,
 * B-02) ; l'aperçu dit ce que l'action reçoit (clé et version, jamais les valeurs) ; « Valider » appelle
 * `POST /v1/plugins/:id/actions/:nom` et le résultat est rendu dans la fenêtre.
 */
export function PluginActionDialog({
  isOpen,
  onOpenChange,
  ticketKey,
  version,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  ticketKey: string;
  version: number | null;
}) {
  const t = useT();
  const P = t.plugins.run;
  const known = knownPluginsOf(usePluginWidgets(isOpen));
  const [plugin, setPlugin] = useState('');
  const [name, setName] = useState('');
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [result, setResult] = useState<PluginModel | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setPlugin('');
    setName('');
    setPending(false);
    setFailure(null);
    setResult(null);
  }, [isOpen]);

  const ready = NAME_RE.test(plugin.trim()) && NAME_RE.test(name.trim());
  const submit = async () => {
    if (!ready || pending) return;
    setPending(true);
    setFailure(null);
    try {
      const raw = await api<{ result?: unknown }>(
        'POST',
        `/v1/plugins/${enc(plugin.trim())}/actions/${enc(name.trim())}`,
        { key: ticketKey, ...(version !== null ? { version } : {}) },
      );
      setResult(readPluginModel(raw?.result));
      notify({ message: P.actionDone(name.trim(), ticketKey) });
    } catch (error) {
      setFailure(P.failed(error instanceof ApiError ? error.readable : errorMessage(error)));
    } finally {
      setPending(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      size="md"
      title={P.actionTitle(ticketKey)}
      description={P.actionDescription}
      closeLabel={P.close}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {result ? P.close : P.cancel}
          </Button>
          <Button
            variant="primary"
            isPending={pending}
            isDisabled={!ready}
            onPress={() => void submit()}
          >
            {result ? P.again : P.confirm}
          </Button>
        </>
      )}
    >
      <div className="ath-form">
        <NameFields
          plugin={plugin}
          name={name}
          nameLabel={P.actionName}
          onPlugin={setPlugin}
          onName={setName}
          known={known}
        />
        {ready && !result ? (
          <p role="status" className="ath-plugin__preview">
            {P.actionPreview(name.trim(), plugin.trim(), ticketKey, version)}
          </p>
        ) : null}
        {result ? (
          <div role="status" className="ath-plugin__result">
            <p>{P.result}</p>
            <PluginModelView model={result} label={P.result} />
          </div>
        ) : null}
        {failure ? (
          <p role="alert" className="ath-plugin__error">
            {failure}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}

/**
 * « Appeler un connecteur » des Intégrations du projet (L83) : plugin, nom du connecteur et charge externe (JSON) ; l'aperçu
 * dit que les tickets renvoyés par le plugin (50 au plus) sont créés dans le projet sous l'identité de la personne ; après
 * `POST /v1/projects/:p/plugins/:id/connectors/:nom`, les tickets créés sont listés avec leur lien.
 */
export function PluginConnectorDialog({
  isOpen,
  onOpenChange,
  project,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  project: string;
}) {
  const t = useT();
  const P = t.plugins.run;
  const known = knownPluginsOf(usePluginWidgets(isOpen));
  const [plugin, setPlugin] = useState('');
  const [name, setName] = useState('');
  const [payload, setPayload] = useState('');
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [created, setCreated] = useState<string[] | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setPlugin('');
    setName('');
    setPayload('');
    setPending(false);
    setFailure(null);
    setCreated(null);
  }, [isOpen]);

  const parsed = connectorBodyOf({ plugin, name, payload });
  const payloadInvalid = payload.trim() !== '' && !parsed.ok && parsed.problems.includes('payload');
  const submit = async () => {
    if (!parsed.ok || pending) return;
    setPending(true);
    setFailure(null);
    try {
      const raw = await api<unknown>(
        'POST',
        `/v1/projects/${enc(project)}/plugins/${enc(plugin.trim())}/connectors/${enc(name.trim())}`,
        parsed.body,
      );
      const keys = readCreated(raw);
      setCreated(keys);
      notify({ message: P.connectorDone(keys.length) });
    } catch (error) {
      setFailure(P.failed(error instanceof ApiError ? error.readable : errorMessage(error)));
    } finally {
      setPending(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      size="md"
      title={P.connectorTitle}
      description={P.connectorDescription(project)}
      closeLabel={P.close}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {created ? P.close : P.cancel}
          </Button>
          {created ? null : (
            <Button
              variant="primary"
              isPending={pending}
              isDisabled={!parsed.ok}
              onPress={() => void submit()}
            >
              {P.confirm}
            </Button>
          )}
        </>
      )}
    >
      <div className="ath-form">
        <NameFields
          plugin={plugin}
          name={name}
          nameLabel={P.connectorName}
          onPlugin={setPlugin}
          onName={setName}
          known={known}
        />
        <TextArea
          label={P.payload}
          value={payload}
          mono
          hint={P.payloadHint}
          onChange={setPayload}
          {...(payloadInvalid ? { errorMessage: P.payloadInvalid } : {})}
        />
        {parsed.ok && created === null ? (
          <p role="status" className="ath-plugin__preview">
            {P.connectorPreview(name.trim(), plugin.trim(), project)}
          </p>
        ) : null}
        {created ? (
          <div role="status" className="ath-plugin__result">
            <p>{P.created(created.length)}</p>
            {created.length > 0 ? (
              <ul className="ath-plugin__created">
                {created.map((key) => (
                  <li key={key}>
                    <Link
                      className="ath-plugin__key"
                      to={`/p/${enc(projectOfKey(key))}/a/${enc(key)}`}
                    >
                      {key}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
        {failure ? (
          <p role="alert" className="ath-plugin__error">
            {failure}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
