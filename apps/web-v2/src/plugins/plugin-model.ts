import { PROJECT_ROLES, type Role } from '../shell/roles';

/**
 * Extensions des plugins (L83, phase L), modèle pur. API existante, non touchée :
 * - `GET /v1/widgets` (`Integrations_listWidgets`) : les cartes déclarées par les plugins activés `{ plugin, name, title }` ;
 * - `GET /v1/plugins/:id/widgets/:nom?project=` (`Integrations_pluginWidget`) : `{ model }`, un modèle de données JSON
 *   (100 Ko au plus) rendu par l'interface, jamais du HTML du plugin. Le guide des plugins décrit le modèle `table`
 *   (`title`, `columns`, `rows`) ; un objet de valeurs simples se rend en liste de définitions ; le reste est dit non pris en charge ;
 * - `POST /v1/plugins/:id/actions/:nom` (`Integrations_pluginAction`) : `{ key?, version? }` → `{ result }` ;
 * - `POST /v1/projects/:p/plugins/:id/connectors/:nom` (`Integrations_pluginConnector`) : `{ payload }` → `{ created: clés[] }`
 *   (50 tickets au plus, créés sous l'identité de l'appelant).
 * L'API ne liste ni les actions ni les connecteurs d'un plugin (B-02) : leur nom se saisit.
 */

/**
 * Rôles effectifs de l'API (`withUserRole`) : les routes des plugins sont ouvertes au membre d'équipe et à l'administrateur ;
 * l'assurance qualité, le manager et le PMO en ont les droits, le directeur en lecture seule, le chef de projet porte aussi
 * `athena-team-member` (D-06). Les rôles `finance` seul et sans rôle de projet n'y ont pas accès.
 */
export const PLUGIN_READ_ROLES: readonly Role[] = PROJECT_ROLES;
/** Ceux qui lancent une action ou un connecteur (écriture) : les mêmes, sans le directeur. */
export const PLUGIN_RUN_ROLES: readonly Role[] = PROJECT_ROLES.filter((r) => r !== 'director');

export interface PluginWidgetRef {
  plugin: string;
  name: string;
  title: string;
}

export function readPluginWidgets(raw: unknown): PluginWidgetRef[] | null {
  if (!Array.isArray(raw)) return null;
  return raw.flatMap((w) => {
    const o = w as Record<string, unknown> | null;
    return o && typeof o['plugin'] === 'string' && typeof o['name'] === 'string'
      ? [
          {
            plugin: o['plugin'],
            name: o['name'],
            title: typeof o['title'] === 'string' ? o['title'] : `${o['plugin']} · ${o['name']}`,
          },
        ]
      : [];
  });
}

/** Les plugins connus de la personne : ceux qui déclarent une carte (seule liste lisible par tous). */
export const knownPluginsOf = (widgets: readonly PluginWidgetRef[]): string[] =>
  [...new Set(widgets.map((w) => w.plugin))].sort();

export type Scalar = string | number | boolean | null;

export type PluginModel =
  | { type: 'table'; title: string | null; columns: string[]; rows: Scalar[][] }
  | { type: 'fields'; title: string | null; fields: { label: string; value: Scalar }[] }
  | { type: 'text'; text: string }
  | { type: 'empty' }
  | { type: 'unsupported' };

const isScalar = (v: unknown): v is Scalar =>
  v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean';

/** Lit un modèle de carte ou un résultat d'action : tableau, valeurs simples, texte, vide, ou non pris en charge. */
export function readPluginModel(raw: unknown): PluginModel {
  if (raw === null || raw === undefined) return { type: 'empty' };
  if (typeof raw === 'string' || typeof raw === 'number' || typeof raw === 'boolean')
    return { type: 'text', text: String(raw) };
  if (typeof raw !== 'object' || Array.isArray(raw)) return { type: 'unsupported' };
  const o = raw as Record<string, unknown>;
  const title = typeof o['title'] === 'string' ? o['title'] : null;
  if (Array.isArray(o['columns']) && Array.isArray(o['rows'])) {
    const columns = (o['columns'] as unknown[]).map((c) => String(c));
    const rows = (o['rows'] as unknown[]).flatMap((r) =>
      Array.isArray(r) ? [columns.map((_, i) => (isScalar(r[i]) ? r[i] : null))] : [],
    );
    return { type: 'table', title, columns, rows };
  }
  const fields = Object.entries(o)
    .filter(([k, v]) => k !== 'title' && k !== 'type' && isScalar(v))
    .map(([label, value]) => ({ label, value: value as Scalar }));
  if (fields.length > 0) return { type: 'fields', title, fields };
  return Object.keys(o).length === 0 ? { type: 'empty' } : { type: 'unsupported' };
}

/** Une valeur simple en texte (vide pour `null`). */
export const scalarText = (v: Scalar): string => (v === null ? '' : String(v));

/** Nom d'une action, d'un connecteur ou identifiant de plugin saisi : non vide, sans espace ni barre oblique, 100 caractères au plus. */
export const NAME_RE = /^[^\s/?#]{1,100}$/;

export interface ConnectorDraft {
  plugin: string;
  name: string;
  payload: string;
}

export type ConnectorProblem = 'plugin' | 'name' | 'payload';

/** Le corps du connecteur, ou ses problèmes : la charge est un JSON valide (objet, tableau ou valeur). */
export function connectorBodyOf(
  draft: ConnectorDraft,
): { ok: true; body: { payload: unknown } } | { ok: false; problems: ConnectorProblem[] } {
  const problems: ConnectorProblem[] = [];
  if (!NAME_RE.test(draft.plugin.trim())) problems.push('plugin');
  if (!NAME_RE.test(draft.name.trim())) problems.push('name');
  let payload: unknown = undefined;
  try {
    payload = JSON.parse(draft.payload);
  } catch {
    problems.push('payload');
  }
  return problems.length > 0 ? { ok: false, problems } : { ok: true, body: { payload } };
}

export function readCreated(raw: unknown): string[] {
  const created = (raw as { created?: unknown } | null)?.created;
  return Array.isArray(created) ? created.filter((k): k is string => typeof k === 'string') : [];
}

/** Le projet d'une clé de ticket (`SAT1-REQ-0042` → `SAT1`). */
export const projectOfKey = (key: string): string => key.split('-')[0] ?? key;
