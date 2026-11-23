import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Test d'inventaire : chaque opération de `docs/api/openapi.json` a une place dans `docs/ui-v2/inventaire.md`
 * (écran ou action, rôles) ou figure dans la liste explicite des domaines en attente (`PENDING`).
 * Le lot L03 vide `PENDING` ; le test reste alors vert sans exception.
 */

const OPENAPI = new URL('../../../docs/api/openapi.json', import.meta.url);
const INVENTORY = new URL('../../../docs/ui-v2/inventaire.md', import.meta.url);

/** Domaines placés dans l'inventaire (lot L02), dans l'ordre du fichier. */
const PLACED_DOMAINS = [
  'Tickets',
  'Trackers',
  'Recherche',
  'Agile',
  'Planning',
  'Traçabilité',
  'Baselines',
  'Code et livraison',
] as const;

interface PendingDomain {
  readonly domain: string;
  /** Toutes les opérations portant l'un de ces tags OpenAPI. */
  readonly tags?: readonly string[];
  /** Opérations isolées, quand le tag est partagé avec un domaine déjà placé. */
  readonly operations?: readonly string[];
}

/** Domaines en attente (lot L03). Liste explicite : à vider au lot L03. */
const PENDING: readonly PendingDomain[] = [
  { domain: 'Normatif', tags: ['Normative', 'Lifecycle', 'ProjectTemplate', 'Template'] },
  { domain: 'Accès', tags: ['Access', 'Member'] },
  { domain: 'Approbations', tags: ['Approval'] },
  {
    domain: 'Tableaux de bord',
    tags: ['Dashboard', 'DashboardTemplate', 'ProjectOverview', 'StatusNote', 'ProjectMeta', 'ProjectRisk'],
  },
  {
    domain: 'Équipes',
    tags: ['Team', 'Capacity', 'Allocation'],
    operations: ['Worklog_plannedVsConsumed'],
  },
  { domain: 'Finances', tags: ['Finance'] },
  { domain: 'Portefeuille', tags: ['Portfolio', 'Dependency', 'Prioritization', 'PpmSettings'] },
  { domain: 'Notifications', tags: ['Notify', 'Pin', 'Preference', 'Pat'] },
  {
    domain: 'Automatisation',
    operations: [
      'Integrations_createRule',
      'Integrations_listRules',
      'Integrations_toggleRule',
      'Integrations_ruleRuns',
      'Integrations_createWebhook',
      'Integrations_listWebhooks',
      'Integrations_deliveries',
      'Integrations_replay',
      'Integrations_createInbound',
      'Integrations_receiveInbound',
      'Integrations_importData',
      'Integrations_installPlugin',
      'Integrations_listPlugins',
      'Integrations_togglePlugin',
      'Integrations_uninstallPlugin',
      'Integrations_pluginAction',
      'Integrations_pluginConnector',
      'Integrations_pluginWidget',
      'Integrations_listWidgets',
      'Integrations_fieldTypeNames',
    ],
  },
  { domain: 'Administration', tags: ['Feature', 'Calendar', 'Appearance', 'Brand', 'PlatformStatus', 'Privacy'] },
  { domain: 'Projets', operations: ['Core_listProjects', 'Core_createProject'] },
  { domain: 'Bff', tags: ['Bff'] },
  { domain: 'Health', tags: ['Health'] },
  { domain: 'Metrics', tags: ['Metrics'] },
  { domain: 'GraphQL', tags: ['Graphql'] },
  { domain: 'OpenApi', tags: ['OpenApi'] },
];

/** Rôles Keycloak, dans l'ordre d'affichage de l'inventaire (préfixe `athena-` omis). */
const ROLE_ORDER = ['admin', 'pm', 'pmo', 'director', 'manager', 'qa', 'finance', 'team-member'] as const;
const PROJECT_RIGHTS = ['—', 'responsable du projet', 'administrateur du tracker'] as const;
const IMPLEMENTED = ['non', 'oui'] as const;
/** Vocabulaire (ADR-0003) : « Ticket », jamais « item » ni « artefact » dans le texte de l'interface. */
const FORBIDDEN_WORDS = /\b(items?|artefacts?|artifacts?)\b/i;

interface Operation {
  readonly id: string;
  readonly method: string;
  readonly path: string;
  readonly tags: readonly string[];
  readonly roles: readonly string[] | undefined;
  readonly open: boolean;
}

interface Row {
  readonly domain: string;
  readonly id: string;
  readonly route: string;
  readonly screen: string;
  readonly roles: string;
  readonly projectRight: string;
  readonly implemented: string;
}

function readOperations(): Operation[] {
  const spec = JSON.parse(readFileSync(OPENAPI, 'utf8')) as {
    paths: Record<string, Record<string, { operationId?: string; tags?: string[]; security?: unknown[]; 'x-athena-roles'?: string[] }>>;
  };
  const out: Operation[] = [];
  for (const [path, item] of Object.entries(spec.paths)) {
    for (const [method, op] of Object.entries(item)) {
      if (!op || typeof op !== 'object' || !op.operationId) continue;
      out.push({
        id: op.operationId,
        method: method.toUpperCase(),
        path,
        tags: op.tags ?? [],
        roles: op['x-athena-roles'],
        open: (op.security ?? []).length === 0,
      });
    }
  }
  return out;
}

/**
 * Rôles autorisés, affichés comme dans l'inventaire. Règle du garde d'authentification : l'assurance qualité, le manager et le PMO
 * ont aussi les droits d'un membre d'équipe ; le directeur ceux d'un membre d'équipe en lecture seule (GET).
 */
function effectiveRoles(op: Operation): string {
  if (!op.roles) return op.open ? 'public' : 'compte connecté';
  const set = new Set(op.roles.map((r) => r.replace(/^athena-/, '')));
  if (set.has('team-member')) {
    set.add('qa');
    set.add('manager');
    set.add('pmo');
    if (op.method === 'GET') set.add('director');
  }
  const list = ROLE_ORDER.filter((r) => set.has(r));
  return list.length === ROLE_ORDER.length ? 'tous' : list.join(', ');
}

function cells(line: string): string[] {
  return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
}

function unquote(cell: string): string {
  return cell.replace(/^`|`$/g, '');
}

function readInventory(): { rows: Row[]; summary: Map<string, number>; pending: string[] } {
  const rows: Row[] = [];
  const summary = new Map<string, number>();
  const pending: string[] = [];
  let section = '';
  for (const line of readFileSync(INVENTORY, 'utf8').split(/\r?\n/)) {
    const heading = /^##\s+(.+?)\s*$/.exec(line);
    if (heading) {
      section = heading[1]!;
      continue;
    }
    if (section === 'En attente') {
      const bullet = /^-\s+(.+?)\s*$/.exec(line);
      if (bullet) pending.push(bullet[1]!);
      continue;
    }
    if (!line.startsWith('|')) continue;
    const c = cells(line);
    if (c[0] === 'Domaine' || c[0] === 'operationId' || /^-+$/.test(c[0] ?? '')) continue;
    if (section === 'Synthèse') {
      summary.set(c[0]!, Number(c[1]));
      continue;
    }
    if (c.length !== 6) throw new Error(`Ligne mal formée dans l'inventaire (6 colonnes attendues) : ${line}`);
    rows.push({
      domain: section,
      id: unquote(c[0]!),
      route: unquote(c[1]!),
      screen: c[2]!,
      roles: c[3]!,
      projectRight: c[4]!,
      implemented: c[5]!,
    });
  }
  return { rows, summary, pending };
}

const operations = readOperations();
const byId = new Map(operations.map((o) => [o.id, o]));
const inventory = readInventory();

function pendingIds(entry: PendingDomain): string[] {
  const ids = new Set<string>(entry.operations ?? []);
  for (const op of operations) if (op.tags.some((t) => entry.tags?.includes(t))) ids.add(op.id);
  return [...ids];
}

describe('inventaire OpenAPI vers interface', () => {
  it('lit le contrat : operationId uniques', () => {
    expect(operations.length).toBeGreaterThan(0);
    expect(byId.size).toBe(operations.length);
  });

  it('place chaque opération exactement une fois, dans l’inventaire ou dans les domaines en attente', () => {
    const placed = new Map<string, string>();
    for (const row of inventory.rows) {
      expect(placed.has(row.id), `${row.id} figure deux fois dans l'inventaire`).toBe(false);
      placed.set(row.id, row.domain);
    }
    const pending = new Map<string, string>();
    for (const entry of PENDING) {
      const ids = pendingIds(entry);
      expect(ids.length, `domaine en attente sans opération : ${entry.domain}`).toBeGreaterThan(0);
      for (const id of entry.operations ?? [])
        expect(byId.has(id), `opération en attente inconnue de l'OpenAPI : ${id}`).toBe(true);
      for (const id of ids) {
        expect(pending.has(id), `${id} figure dans deux domaines en attente (${pending.get(id)}, ${entry.domain})`).toBe(false);
        pending.set(id, entry.domain);
      }
    }
    const both = [...placed.keys()].filter((id) => pending.has(id));
    expect(both, 'opérations à la fois placées et en attente : les retirer de PENDING').toEqual([]);
    const missing = operations.map((o) => o.id).filter((id) => !placed.has(id) && !pending.has(id));
    expect(missing, 'opérations sans place ni domaine en attente').toEqual([]);
    expect(placed.size + pending.size).toBe(operations.length);
  });

  it('ne cite que des opérations qui existent, avec leur méthode, leur chemin et leurs rôles', () => {
    for (const row of inventory.rows) {
      const op = byId.get(row.id);
      expect(op, `${row.id} n'existe pas dans l'OpenAPI`).toBeDefined();
      expect(row.route, `${row.id} : méthode et chemin`).toBe(`${op!.method} ${op!.path}`);
      expect(row.roles, `${row.id} : rôles`).toBe(effectiveRoles(op!));
    }
  });

  it('range chaque opération dans un domaine connu, avec une synthèse exacte', () => {
    for (const row of inventory.rows)
      expect(PLACED_DOMAINS as readonly string[], `domaine inconnu : ${row.domain}`).toContain(row.domain);
    for (const domain of PLACED_DOMAINS) {
      const count = inventory.rows.filter((r) => r.domain === domain).length;
      expect(count, `domaine vide : ${domain}`).toBeGreaterThan(0);
      expect(inventory.summary.get(domain), `synthèse du domaine ${domain}`).toBe(count);
    }
    expect([...inventory.summary.keys()]).toEqual([...PLACED_DOMAINS]);
  });

  it('renseigne chaque ligne avec des valeurs du vocabulaire', () => {
    for (const row of inventory.rows) {
      expect(row.screen.length, `${row.id} : écran ou action manquant`).toBeGreaterThan(10);
      expect(FORBIDDEN_WORDS.test(row.screen), `${row.id} : « item » ou « artefact » dans « ${row.screen} »`).toBe(false);
      expect(PROJECT_RIGHTS as readonly string[], `${row.id} : droit projet`).toContain(row.projectRight);
      expect(IMPLEMENTED as readonly string[], `${row.id} : implémenté`).toContain(row.implemented);
    }
  });

  it('liste dans l’inventaire les mêmes domaines en attente que le test', () => {
    expect(inventory.pending).toEqual(PENDING.map((p) => p.domain));
  });

  it('couvre tout le contrat une fois PENDING vidé', () => {
    const placed = inventory.rows.length;
    const pending = PENDING.reduce((n, p) => n + pendingIds(p).length, 0);
    expect(placed + pending).toBe(operations.length);
    if (PENDING.length === 0) expect(placed).toBe(operations.length);
  });
});
