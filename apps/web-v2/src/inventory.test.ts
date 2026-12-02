import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ROLE_ORDER } from './docs';
import { screenOf } from './screens';

/**
 * Test d'inventaire : chaque opération de `docs/api/openapi.json` a exactement une place dans `docs/ui-v2/inventaire.md`
 * (écran ou action, rôles). Aucune exception : toute nouvelle opération d'API fait échouer le test tant qu'elle n'est pas placée.
 */

const OPENAPI = new URL('../../../docs/api/openapi.json', import.meta.url);
const INVENTORY = new URL('../../../docs/ui-v2/inventaire.md', import.meta.url);

/** Domaines de l'inventaire, dans l'ordre du fichier (L02 puis L03). */
const DOMAINS = [
  'Tickets',
  'Trackers',
  'Recherche',
  'Agile',
  'Planning',
  'Traçabilité',
  'Baselines',
  'Code et livraison',
  'Normatif',
  'Accès',
  'Approbations',
  'Tableaux de bord',
  'Équipes',
  'Finances',
  'Portefeuille',
  'Notifications',
  'Automatisation',
  'Administration',
  'Projets',
  'Bff',
  'Health',
  'Metrics',
  'GraphQL',
  'OpenApi',
] as const;

const PROJECT_RIGHTS = ['—', 'responsable du projet', 'administrateur du tracker'] as const;
/**
 * Depuis L71, trois états : `oui` (fonction livrée par la v2, testée par le lot qui l'a livrée), `écart` (fonction non livrée,
 * justifiée par une référence entre parenthèses dans la colonne « Écran ou action » : `(B-nn)` de `besoins-api.md`,
 * `(D-nn)` de `decisions.md` ou `(Lnn)` d'un lot de `PLAN.md`) et `non` (non résolu — plus aucune ligne ne peut rester `non` depuis L71).
 */
const IMPLEMENTED = ['non', 'oui', 'écart'] as const;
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
    paths: Record<
      string,
      Record<
        string,
        { operationId?: string; tags?: string[]; security?: unknown[]; 'x-athena-roles'?: string[] }
      >
    >;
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
 * ont aussi les droits d'un membre d'équipe ; le directeur ceux d'un membre d'équipe en lecture seule (GET). Hypothèse de
 * déploiement (D-06) : un chef de projet a toujours aussi le rôle `athena-team-member`, donc ses droits.
 */
function effectiveRoles(op: Operation): string {
  if (!op.roles) return op.open ? 'public' : 'compte connecté';
  const set = new Set(op.roles.map((r) => r.replace(/^athena-/, '')));
  if (set.has('team-member')) {
    set.add('qa');
    set.add('manager');
    set.add('pmo');
    set.add('pm');
    if (op.method === 'GET') set.add('director');
  }
  const list = ROLE_ORDER.filter((r) => set.has(r));
  return list.length === ROLE_ORDER.length ? 'tous' : list.join(', ');
}

function cells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
}

function unquote(cell: string): string {
  return cell.replace(/^`|`$/g, '');
}

function readInventory(): {
  rows: Row[];
  summary: Map<string, number>;
  total: number;
  sections: string[];
} {
  const rows: Row[] = [];
  const summary = new Map<string, number>();
  const sections: string[] = [];
  let total = Number.NaN;
  let section = '';
  for (const line of readFileSync(INVENTORY, 'utf8').split(/\r?\n/)) {
    const heading = /^##\s+(.+?)\s*$/.exec(line);
    if (heading) {
      section = heading[1]!;
      sections.push(section);
      continue;
    }
    if (!line.startsWith('|')) continue;
    const c = cells(line);
    if (c[0] === 'Domaine' || c[0] === 'operationId' || /^-+$/.test(c[0] ?? '')) continue;
    if (section === 'Synthèse') {
      if (c[0] === '**Total**') total = Number(c[1]!.replace(/\*/g, ''));
      else summary.set(c[0]!, Number(c[1]));
      continue;
    }
    if (c.length !== 6)
      throw new Error(`Ligne mal formée dans l'inventaire (6 colonnes attendues) : ${line}`);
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
  return { rows, summary, total, sections };
}

const operations = readOperations();
const byId = new Map(operations.map((o) => [o.id, o]));
const inventory = readInventory();

describe('inventaire OpenAPI vers interface', () => {
  it('lit le contrat : operationId uniques, tous les rôles déclarés connus de l’inventaire', () => {
    expect(operations.length).toBeGreaterThan(0);
    expect(byId.size).toBe(operations.length);
    const known = new Set<string>(ROLE_ORDER);
    for (const op of operations)
      for (const role of op.roles ?? [])
        expect(
          known.has(role.replace(/^athena-/, '')),
          `${op.id} : rôle inconnu de l'inventaire (${role})`,
        ).toBe(true);
  });

  it('place chaque opération exactement une fois, sans exception', () => {
    const placed = new Set<string>();
    for (const row of inventory.rows) {
      expect(placed.has(row.id), `${row.id} figure deux fois dans l'inventaire`).toBe(false);
      placed.add(row.id);
    }
    const missing = operations.map((o) => o.id).filter((id) => !placed.has(id));
    expect(missing, 'opérations sans place dans l’inventaire').toEqual([]);
    expect(placed.size).toBe(operations.length);
    expect(inventory.sections, 'plus aucune section « En attente »').not.toContain('En attente');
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
      expect(DOMAINS as readonly string[], `domaine inconnu : ${row.domain}`).toContain(row.domain);
    for (const domain of DOMAINS) {
      const count = inventory.rows.filter((r) => r.domain === domain).length;
      expect(count, `domaine vide : ${domain}`).toBeGreaterThan(0);
      expect(inventory.summary.get(domain), `synthèse du domaine ${domain}`).toBe(count);
    }
    expect([...inventory.summary.keys()]).toEqual([...DOMAINS]);
    expect(inventory.total, 'total de la synthèse').toBe(operations.length);
  });

  it('renseigne chaque ligne avec des valeurs du vocabulaire', () => {
    for (const row of inventory.rows) {
      const screen = screenOf(row.screen);
      expect(
        screen,
        `${row.id} : « ${row.screen} » ne commence pas par un écran du glossaire`,
      ).toBeDefined();
      expect(
        FORBIDDEN_WORDS.test(row.screen),
        `${row.id} : « item » ou « artefact » dans « ${row.screen} »`,
      ).toBe(false);
      expect(PROJECT_RIGHTS as readonly string[], `${row.id} : droit projet`).toContain(
        row.projectRight,
      );
      expect(IMPLEMENTED as readonly string[], `${row.id} : implémenté`).toContain(row.implemented);
    }
  });

  it('L71 : aucune opération ne reste « non » — chaque ligne est « oui » ou « écart » justifié', () => {
    const unresolved = inventory.rows.filter((r) => r.implemented === 'non');
    expect(
      unresolved.map((r) => r.id),
      'opérations encore « non » (L71 exige 362/362 résolus : « oui » ou « écart » justifié)',
    ).toEqual([]);
  });

  it('L71 : chaque « écart » cite une référence connue (B-nn, D-nn ou Lnn)', () => {
    const besoins = readFileSync(
      new URL('../../../docs/ui-v2/besoins-api.md', import.meta.url),
      'utf8',
    );
    const decisions = readFileSync(
      new URL('../../../docs/ui-v2/decisions.md', import.meta.url),
      'utf8',
    );
    const plan = readFileSync(
      new URL('../../../docs/refonte-ihm/PLAN.md', import.meta.url),
      'utf8',
    );
    const known = new Set<string>();
    for (const m of besoins.matchAll(/^## (B-\d+)/gm)) known.add(m[1]!);
    for (const m of decisions.matchAll(/^## (D-\d+)/gm)) known.add(m[1]!);
    for (const m of plan.matchAll(/^#### (L\d+[a-z]?) /gm)) known.add(m[1]!);
    for (const row of inventory.rows) {
      if (row.implemented !== 'écart') continue;
      const refs = [...row.screen.matchAll(/\((B-\d+|D-\d+|L\d+[a-z]?)\)/g)].map((m) => m[1]!);
      expect(
        refs.length,
        `${row.id} : « écart » sans référence (B-nn, D-nn ou Lnn) dans « ${row.screen} »`,
      ).toBeGreaterThan(0);
      for (const ref of refs)
        expect(known.has(ref), `${row.id} : référence inconnue (${ref})`).toBe(true);
    }
  });
});
