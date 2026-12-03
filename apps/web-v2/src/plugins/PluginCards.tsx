import { useCallback, useContext, useEffect, useState } from 'react';
import { Button, Skeleton } from '@athena/ui-v2';
import { ApiError, api, errorMessage } from '@athena/web-core';
import { useT } from '../i18n';
import { ShellContext } from '../shell/shell-context';
import { hasAny } from '../shell/roles';
import {
  PLUGIN_READ_ROLES,
  readPluginModel,
  readPluginWidgets,
  type PluginModel,
  type PluginWidgetRef,
} from './plugin-model';
import { PluginModelView } from './PluginModelView';
import './plugins.css';

/** `GET /v1/widgets` : les cartes déclarées par les plugins activés ; une panne ou un refus vaut « aucune ». */
export function usePluginWidgets(on: boolean): PluginWidgetRef[] {
  const [widgets, setWidgets] = useState<PluginWidgetRef[]>([]);
  useEffect(() => {
    if (!on) return undefined;
    let live = true;
    api<unknown>('GET', '/v1/widgets').then(
      (raw) => {
        if (live) setWidgets(readPluginWidgets(raw) ?? []);
      },
      () => {
        if (live) setWidgets([]);
      },
    );
    return () => {
      live = false;
    };
  }, [on]);
  return widgets;
}

/**
 * Les cartes des plugins (L83) sous le tableau de bord de Mon travail et de la vue d'ensemble d'un projet : une carte par widget
 * déclaré (`GET /v1/widgets`), son modèle lu à part (`GET /v1/plugins/:id/widgets/:nom?project=`) et rendu par l'interface. Le
 * classeur du tableau de bord ne sait pas garder une carte de plugin (aucun genre `plugin` dans l'API, B-02) : elles ont leur
 * section, absente quand aucun plugin n'en déclare ou pour un rôle que l'API refuse (`finance` seul).
 */
export function PluginCards({ project }: { project?: string }) {
  const t = useT();
  const P = t.plugins;
  // hors de la coque (écran rendu seul), aucune lecture : les rôles ne sont pas connus
  const shell = useContext(ShellContext);
  const widgets = usePluginWidgets(shell !== null && hasAny(shell.roles, PLUGIN_READ_ROLES));
  if (widgets.length === 0) return null;
  return (
    <section className="ath-plugin__cards" aria-labelledby="ath-plugin-cards-title">
      <h2 className="ath-plugin__cards-title" id="ath-plugin-cards-title">
        {P.cards.title}
      </h2>
      <p className="ath-plugin__note">{P.cards.lead}</p>
      <ul className="ath-plugin__grid">
        {widgets.map((w) => (
          <li key={`${w.plugin}/${w.name}`}>
            <PluginCard widget={w} project={project ?? ''} />
          </li>
        ))}
      </ul>
    </section>
  );
}

type CardState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; model: PluginModel };

function PluginCard({ widget, project }: { widget: PluginWidgetRef; project: string }) {
  const t = useT();
  const P = t.plugins;
  const [state, setState] = useState<CardState>({ status: 'loading' });
  const [run, setRun] = useState(0);
  const retry = useCallback(() => setRun((n) => n + 1), []);
  useEffect(() => {
    let live = true;
    setState({ status: 'loading' });
    const query = project ? `?project=${encodeURIComponent(project)}` : '';
    api<{ model?: unknown }>(
      'GET',
      `/v1/plugins/${encodeURIComponent(widget.plugin)}/widgets/${encodeURIComponent(widget.name)}${query}`,
    ).then(
      (raw) => {
        if (live) setState({ status: 'ready', model: readPluginModel(raw?.model) });
      },
      (error: unknown) => {
        if (live)
          setState({
            status: 'error',
            message: error instanceof ApiError ? error.readable : errorMessage(error),
          });
      },
    );
    return () => {
      live = false;
    };
  }, [widget.plugin, widget.name, project, run]);

  return (
    <article className="ath-plugin__card" aria-label={widget.title}>
      <h3 className="ath-plugin__card-title">{widget.title}</h3>
      <p className="ath-plugin__source">{P.cards.source(widget.plugin)}</p>
      {state.status === 'loading' ? (
        <Skeleton label={P.cards.loading(widget.title)} lines={3} />
      ) : state.status === 'error' ? (
        <div role="alert" className="ath-plugin__note">
          <p>{P.cards.failed(state.message)}</p>
          <Button variant="secondary" size="sm" onPress={retry}>
            {P.cards.retry}
          </Button>
        </div>
      ) : (
        <PluginModelView model={state.model} label={widget.title} />
      )}
    </article>
  );
}
