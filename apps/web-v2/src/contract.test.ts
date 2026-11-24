import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  ROLE_ORDER,
  parseRoles,
  readDoc,
  readTables,
  tablesWith,
  unquote,
  type Table,
} from './docs';
import { SCREENS, screenOf } from './screens';

/**
 * Contrat des documents de cadrage (lot L04) : `urls.md` (adresses, redirections, rail, sections), `parcours.md` (tâches chiffrées)
 * et `besoins-api.md`, rapprochés de l'inventaire. Un écran, une section ou une tâche qui n'existe pas dans l'un de ces fichiers
 * fait échouer le test.
 */

const inventory = readTables(readDoc('inventaire.md'), 'inventaire.md');
const urls = readTables(readDoc('urls.md'), 'urls.md');
const journeys = readTables(readDoc('parcours.md'), 'parcours.md');
const journeysText = readDoc('parcours.md');
const needsText = readDoc('besoins-api.md');
const urlsText = readDoc('urls.md');
const REALM = new URL('../../../deploy/dev/keycloak/athena-realm.json', import.meta.url);

// ---------------------------------------------------------------------------------------------------------------------------------
// Adresses

/**
 * Adresses citées par le § 3.2 du prompt. Les redirections y sont écrites sans leur préfixe `/p/:p` (hors `/me` et `/org`) ;
 * `:t` désigne `:tracker`. Recopiées ici parce que le prompt n'est pas versionné.
 */
const PROMPT_ROUTES = [
  '/',
  '/projets',
  '/recherche',
  '/notifications',
  '/profil',
  '/admin',
  '/charge',
  '/capacite',
  '/finances',
  '/portefeuilles',
  '/portefeuilles/:clé',
  '/portefeuilles/:clé/roadmap',
  '/portefeuilles/:clé/revues/:id',
  '/p/:p',
  '/p/:p/a/:clé',
  '/p/:p/backlog',
  '/p/:p/board',
  '/p/:p/board/:board',
  '/p/:p/planning',
  '/p/:p/trackers',
  '/p/:p/t/:tracker/:vue',
  '/p/:p/rapports/:r',
  '/p/:p/parametres/:s',
  '/p/:p/parametres/:s/:tracker',
  '/p/:p/documents',
  '/p/:p/documents/:doc',
  '/p/:p/fiche',
  '/p/:p/recherche',
] as const;
const PROMPT_REDIRECTS = [
  '/me',
  '/org',
  '/roadmap',
  '/tracabilite',
  '/conformite',
  '/code',
  '/activite',
  '/membres',
  '/planification',
  '/manage',
  '/trackers/:t/config',
] as const;

/** Écrans de la coque ou appels de machine : pas d'entrée du rail. */
const NO_RAIL_ENTRY = [
  'Aucun écran',
  'Coque',
  'Connexion',
  'Création contextuelle',
  'Rail',
  'Rail du projet',
  'Barre haute',
];

const GLOBAL_RAIL = [
  'Mon travail',
  'Boîte de réception',
  'Recherche',
  'Projets',
  'Portefeuilles',
  'Charge',
  'Capacité',
  'Finances',
  'Favoris',
  'Récents',
  'Plugins',
  'Administration',
];
const PROJECT_RAIL = [
  'Vue d’ensemble',
  'Backlog',
  'Board',
  'Planning',
  'Trackers',
  'Documents',
  'Rapports',
  'Paramètres',
];

function pathOf(address: string): string {
  return unquote(address).split('?')[0]!;
}

/** Une adresse à paramètres vers une expression régulière ; les paramètres valent un segment. */
function pattern(address: string): RegExp {
  const escaped = pathOf(address)
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/:[^/\\]+/g, '[^/]+');
  return new RegExp(`^${escaped}$`);
}

/** Une adresse à paramètres vers une adresse concrète : chaque paramètre devient `x`. */
function concrete(address: string): string {
  return pathOf(address).replace(/:[^/]+/g, 'x');
}

function table(all: readonly Table[], header: readonly string[]): Table {
  const found = tablesWith(all, header);
  expect(found.length, `tableau « ${header.join(' | ')} » absent`).toBeGreaterThan(0);
  return found[0]!;
}

interface InventoryRow {
  readonly id: string;
  readonly screen: string;
  readonly roles: string[];
}

const inventoryRows: InventoryRow[] = inventory
  .filter((t) => t.header[0] === 'operationId')
  .flatMap((t) =>
    t.rows.map((r) => ({ id: unquote(r[0]!), screen: r[2]!, roles: parseRoles(r[3]!) })),
  );

const roleOf = new Map(inventoryRows.map((r) => [r.id, r.roles]));

/** Union des rôles des lignes d'inventaire dont le premier écran est `names`. */
function rolesOfScreens(...names: string[]): string {
  const set = new Set<string>();
  for (const row of inventoryRows)
    if (names.includes(screenOf(row.screen.split(' ; ')[0]!) ?? ''))
      for (const r of row.roles) set.add(r);
  const list = ROLE_ORDER.filter((r) => set.has(r));
  return list.length === ROLE_ORDER.length ? 'tous' : list.join(', ');
}

const routes = table(urls, ['Adresse', 'Statut', 'Écran', 'Module ou rôle']).rows.map((r) => ({
  address: unquote(r[0]!),
  status: r[1]!,
  screen: r[2]!,
}));
const redirects = table(urls, ['Ancienne adresse', 'Cible', 'Origine']).rows.map((r) => ({
  from: unquote(r[0]!),
  to: unquote(r[1]!),
  origin: r[2]!,
}));
const routePatterns = routes.map((r) => pattern(r.address));
const matchesRoute = (address: string): boolean =>
  routePatterns.some((p) => p.test(concrete(address)));

describe('urls.md : adresses et redirections', () => {
  it('reprend toutes les adresses du § 3.2 du prompt', () => {
    const declared = new Set(routes.map((r) => r.address));
    for (const route of PROMPT_ROUTES)
      expect(declared.has(route), `${route} absente des routes`).toBe(true);
    const sources = new Set(redirects.map((r) => r.from));
    for (const old of PROMPT_REDIRECTS) {
      const full = old === '/me' || old === '/org' ? old : `/p/:p${old.replace(':t', ':tracker')}`;
      expect(sources.has(full), `${old} (${full}) absente des redirections`).toBe(true);
    }
  });

  it('ne déclare qu’une fois chaque adresse, avec un statut connu', () => {
    const addresses = routes.map((r) => r.address);
    expect(new Set(addresses).size, 'adresse en double').toBe(addresses.length);
    for (const r of routes)
      expect(['existante', 'nouvelle'], `${r.address} : statut`).toContain(r.status);
    const sources = redirects.map((r) => r.from);
    expect(new Set(sources).size, 'redirection en double').toBe(sources.length);
  });

  it('mène chaque redirection à une route, sans chaîne ni ancienne adresse qui soit aussi une route', () => {
    const sourcePatterns = redirects.map((r) => pattern(r.from));
    for (const r of redirects) {
      expect(matchesRoute(r.to), `${r.from} : la cible ${r.to} n’est pas une route déclarée`).toBe(
        true,
      );
      expect(
        sourcePatterns.some((p) => p.test(concrete(r.to))),
        `${r.from} : la cible ${r.to} est elle-même redirigée`,
      ).toBe(false);
      expect(
        routePatterns.some((p) => p.test(concrete(r.from))),
        `${r.from} est aussi une route`,
      ).toBe(false);
      expect(r.origin.startsWith('existante'), `${r.from} : origine`).toBe(true);
    }
  });

  it('range chaque écran du glossaire à une entrée du rail, avec une adresse qui existe', () => {
    const rows = table(urls, ['Écran', 'Adresse', 'Entrée du rail']).rows;
    const byScreen = new Map(rows.map((r) => [r[0]!, r]));
    expect(byScreen.size, 'écran en double').toBe(rows.length);
    const rail = [...GLOBAL_RAIL, ...PROJECT_RAIL];
    for (const name of SCREENS) {
      if (NO_RAIL_ENTRY.includes(name)) continue;
      const row = byScreen.get(name);
      expect(row, `${name} : aucune ligne dans « Écrans et entrée du rail »`).toBeDefined();
      const entry = row![2]!;
      expect(
        entry.startsWith('Aucune') || rail.some((e) => entry === e || entry.startsWith(`${e} :`)),
        `${name} : entrée « ${entry} » inconnue du rail`,
      ).toBe(true);
      if (row![1]!.startsWith('`'))
        expect(matchesRoute(row![1]!), `${name} : l’adresse ${row![1]} n’est pas une route`).toBe(
          true,
        );
    }
    for (const name of byScreen.keys())
      expect(SCREENS as readonly string[], `${name} : écran hors glossaire`).toContain(name);
  });

  it('rattache les quatre écrans signalés par la revue à une entrée du rail', () => {
    const rows = new Map(
      table(urls, ['Écran', 'Adresse', 'Entrée du rail']).rows.map((r) => [r[0]!, r[2]!]),
    );
    expect(rows.get('Versions')).toMatch(/^Planning/);
    expect(rows.get('Page du sprint')).toMatch(/^Backlog/);
    expect(rows.get('Barre de vues du projet')).toMatch(/^Trackers/);
    expect(rows.get('Vue Arbre du tracker')).toMatch(/^Trackers/);
  });

  it('fixe l’ordre du rail global et du rail du projet, chaque entrée avec son adresse', () => {
    const global = table(urls, ['Entrée', 'Adresse', 'Module', 'Rôles']).rows;
    expect(global.map((r) => r[0])).toEqual(GLOBAL_RAIL);
    const project = table(urls, ['Entrée', 'Adresse', 'Module']).rows;
    expect(project.map((r) => r[0])).toEqual(PROJECT_RAIL);
    for (const r of [...global, ...project])
      if (r[1]!.startsWith('`')) expect(matchesRoute(r[1]!), `${r[0]} : ${r[1]}`).toBe(true);
  });

  it('compare les rôles du rail global à l’inventaire, l’Administration étant réservée à athena-admin', () => {
    const global = table(urls, ['Entrée', 'Adresse', 'Module', 'Rôles']).rows;
    const expected: Record<string, string> = {
      'Mon travail': rolesOfScreens('Mon travail'),
      'Boîte de réception': rolesOfScreens('Boîte de réception'),
      Recherche: rolesOfScreens('Recherche'),
      Projets: rolesOfScreens('Projets'),
      Portefeuilles: rolesOfScreens('Portefeuille', 'Portefeuilles'),
      Charge: rolesOfScreens('Charge'),
      Capacité: rolesOfScreens('Capacité'),
      Finances: rolesOfScreens('Finances'),
      Favoris: ROLE_ORDER.filter((r) => roleOf.get('Pin_list')!.includes(r)).join(', '),
      Récents: ROLE_ORDER.filter((r) => roleOf.get('Pin_list')!.includes(r)).join(', '),
      Administration: 'admin',
    };
    for (const [entry, roles] of Object.entries(expected))
      expect(global.find((r) => r[0] === entry)?.[3], `rail global : rôles de ${entry}`).toBe(
        roles,
      );
    const admin = tablesWith(urls, ['Écran', 'Section', 'Adresse', 'Module', 'Rôles'])
      .flatMap((tb) => tb.rows)
      .filter((r) => r[0] === 'Administration');
    expect(admin.length).toBeGreaterThan(0);
    for (const r of admin) expect(r[4], `Administration, ${r[1]}`).toBe('admin');
  });

  it('nomme un écran du glossaire dans la colonne Écran de chaque route', () => {
    for (const r of routes)
      expect(
        screenOf(r.screen),
        `${r.address} : « ${r.screen} » ne commence pas par un écran`,
      ).toBeDefined();
  });

  it('laisse l’entrée Paramètres et l’onglet Temps sans condition de module, et ne conditionne rien à ppm.capacity', () => {
    const project = table(urls, ['Entrée', 'Adresse', 'Module']).rows;
    expect(project.find((r) => r[0] === 'Paramètres')?.[2]).toBe('—');
    const tabs = table(urls, ['Onglet', 'Valeur de `onglet`', 'Condition']).rows;
    expect(tabs.find((r) => r[0] === 'Temps')?.[2]).toBe('—');
    for (const tb of urls) {
      const col = tb.header.indexOf('Module');
      if (col >= 0)
        for (const r of tb.rows)
          expect(r[col], `${tb.heading} : ${r[0]}`).not.toContain('ppm.capacity');
    }
    expect(readDoc('parcours.md')).not.toContain('ppm.capacity');
  });

  it('étend ?tab= aux quatre portées du moteur de tableaux de bord', () => {
    const row = table(urls, ['Paramètre', 'Écrans', 'Valeurs']).rows.find((r) => r[0] === '`tab`');
    expect(row).toBeDefined();
    for (const screen of [
      'Mon travail',
      'Vue d’ensemble du projet',
      'Rapports (Avancement)',
      'Portefeuille',
    ])
      expect(row![1], `tab : ${screen}`).toContain(screen);
  });
});

// ---------------------------------------------------------------------------------------------------------------------------------
// Sections

/** Écrans dont l'inventaire nomme la section : `Écran, Section : action`. */
const SECTIONED = [
  'Administration',
  'Paramètres du projet',
  'Paramètres du tracker',
  'Rapports',
  'Portefeuille',
  'Portefeuilles',
  'Profil',
  'Finances',
  'Boîte de réception',
  'Planning',
  'Capacité',
];

/** Les couples (écran, section) cités par une ligne d'inventaire, avec les rôles de la ligne. */
function sectionsOf(row: InventoryRow): { screen: string; section: string; tab: boolean }[] {
  const found: { screen: string; section: string; tab: boolean }[] = [];
  for (const part of row.screen.split(' ; ')) {
    const m = /^([^,:;(]+?), ([^:;(]+?)\s*(:|\(|$)/.exec(part);
    if (!m) continue;
    const screen = m[1]!;
    const tab = /^onglet /.test(m[2]!);
    if (SECTIONED.includes(screen) || (screen === 'Fiche ticket' && tab))
      found.push({ screen, section: m[2]!.replace(/^onglet /, ''), tab });
  }
  return found;
}

const sectionTables = tablesWith(urls, ['Écran', 'Section', 'Adresse', 'Module', 'Rôles']);
const declared = new Map(
  sectionTables
    .flatMap((t) => t.rows)
    .map((r) => [`${r[0]}|${r[1]}`, { address: unquote(r[2]!), roles: parseRoles(r[4]!) }]),
);

describe('urls.md : sections des écrans', () => {
  it('déclare chaque section nommée par l’inventaire, avec une adresse qui existe', () => {
    const rows = sectionTables.flatMap((t) => t.rows);
    expect(new Set(rows.map((r) => `${r[0]}|${r[1]}`)).size, 'section en double').toBe(rows.length);
    for (const r of rows)
      expect(matchesRoute(r[2]!), `${r[0]}, ${r[1]} : l’adresse ${r[2]} n’est pas une route`).toBe(
        true,
      );
    const missing = new Set<string>();
    for (const row of inventoryRows)
      for (const s of sectionsOf(row)) {
        if (s.screen === 'Fiche ticket') continue;
        if (!declared.has(`${s.screen}|${s.section}`))
          missing.add(`${row.id} : ${s.screen}, ${s.section}`);
      }
    expect([...missing], 'sections de l’inventaire absentes de urls.md').toEqual([]);
  });

  it('ne promet à une section que des rôles que l’API laisse entrer', () => {
    const union = new Map<string, Set<string>>();
    for (const row of inventoryRows)
      for (const s of sectionsOf(row)) {
        const set = union.get(`${s.screen}|${s.section}`) ?? new Set<string>();
        for (const r of row.roles) set.add(r);
        union.set(`${s.screen}|${s.section}`, set);
      }
    for (const [key, value] of declared) {
      const allowed = union.get(key);
      expect(allowed, `${key} : section sans opération dans l’inventaire`).toBeDefined();
      for (const role of value.roles)
        expect(
          allowed!.has(role),
          `${key} : le rôle ${role} n’a aucune opération dans cette section`,
        ).toBe(true);
    }
  });

  it('déclare les onglets de la fiche ticket cités par l’inventaire', () => {
    const tabs = table(urls, ['Onglet', 'Valeur de `onglet`', 'Condition']).rows.map((r) => r[0]);
    expect(tabs).toEqual([
      'Liens',
      'Tests',
      'Code',
      'Temps',
      'Discussion',
      'Historique',
      'Approbation',
      'Plugins',
    ]);
    for (const row of inventoryRows)
      for (const s of sectionsOf(row))
        if (s.screen === 'Fiche ticket')
          expect(tabs, `${row.id} : onglet ${s.section}`).toContain(s.section);
  });

  it('utilise des adresses de section stables : segment ou paramètre, jamais un autre mécanisme', () => {
    for (const [key, value] of declared)
      expect(value.address.replace(/:[^/?=&]+/g, ':x'), key).toMatch(/^\/[a-z0-9/:?=&-]*$/);
  });
});

// ---------------------------------------------------------------------------------------------------------------------------------
// Parcours

const PROFILES = [
  'Contributeur, ingénieur V&V',
  'Ingénieur exigences',
  'Chef de projet',
  'PMO, directeur',
  'Finance',
  'Manager',
  'Assurance qualité',
  'Administrateur',
];
const TASK_HEADER = ['Tâche', 'Départ', 'Étapes', 'Actions', 'Écran d’arrivée'];

/** Nombre d'étapes d'une cellule : `—` vaut zéro, sinon les étapes sont séparées par `›`. */
function steps(cell: string): number {
  return cell === '—' ? 0 : cell.split(' › ').filter((s) => s.trim() !== '').length;
}

function journeyOf(heading: string): Table {
  const found = journeys.filter((t) => t.heading === heading);
  expect(found.length, `section « ${heading} » absente de parcours.md`).toBe(1);
  return found[0]!;
}

describe('parcours.md : profils', () => {
  it('décrit les huit profils (six du prompt, plus Finance et Manager), chacun avec ses rôles et un parcours d’écrans connus', () => {
    const headings = [...journeysText.matchAll(/^## (.+)$/gm)].map((m) => m[1]!);
    for (const profile of PROFILES) expect(headings, `profil ${profile}`).toContain(profile);
    const roles = new Set<string>();
    for (const profile of PROFILES) {
      const body = journeysText
        .split(new RegExp(`^## ${profile.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'm'))[1]!
        .split(/^## /m)[0]!;
      const line = /^- \*\*Rôles\*\* : (.+)$/m.exec(body);
      expect(line, `${profile} : ligne Rôles`).not.toBeNull();
      for (const m of line![1]!.matchAll(/`athena-([a-z-]+)`/g)) roles.add(m[1]!);
      const path = /^- \*\*Parcours\*\* : (.+)$/m.exec(body);
      expect(path, `${profile} : ligne Parcours`).not.toBeNull();
      for (const step of path![1]!.split(' › '))
        expect(screenOf(step), `${profile} : « ${step} » n’est pas un écran`).toBeDefined();
    }
    expect([...roles].sort(), 'chaque rôle Keycloak est rattaché à un profil').toEqual(
      [...ROLE_ORDER].sort(),
    );
  });

  it('chiffre chaque tâche : le nombre d’actions est le nombre d’étapes', () => {
    for (const profile of PROFILES) {
      const t = journeyOf(profile);
      expect(t.header).toEqual(TASK_HEADER);
      expect(t.rows.length, `${profile} : tâches courantes`).toBeGreaterThanOrEqual(5);
      for (const r of t.rows) {
        expect(Number(r[3]), `${profile}, ${r[0]} : actions`).toBe(steps(r[2]!));
        expect(screenOf(r[1]!), `${profile}, ${r[0]} : départ « ${r[1]} »`).toBeDefined();
        expect(screenOf(r[4]!), `${profile}, ${r[0]} : arrivée « ${r[4]} »`).toBeDefined();
      }
    }
  });
});

/** Rôles d'un profil : la ligne « Rôles » de sa section de `parcours.md`. */
function profileRoles(profile: string): string[] {
  const body = journeysText.split(/^## /m).find((part) => part.split('\n')[0]!.trim() === profile)!;
  const line = /^- \*\*Rôles\*\* : (.+)$/m.exec(body)!;
  return [...line[1]!.matchAll(/`athena-([a-z-]+)`/g)].map((m) => m[1]!);
}

/**
 * Rôles que l'API laisse entrer à l'écran d'arrivée d'une tâche : ceux de la section de `urls.md` quand l'arrivée en nomme une,
 * sinon l'union des rôles des opérations de l'inventaire dont une des lignes d'écran commence par cet écran.
 */
function arrivalRoles(arrival: string): Set<string> {
  const screen = screenOf(arrival)!;
  const section = arrival.slice(screen.length).replace(/^, /, '');
  const found = new Set<string>();
  if (section !== '') {
    const entry = declared.get(`${screen}|${section}`);
    if (entry) return new Set(entry.roles);
    for (const row of inventoryRows)
      for (const s of sectionsOf(row))
        if (s.screen === screen && s.section === section) for (const r of row.roles) found.add(r);
    return found;
  }
  for (const row of inventoryRows)
    if (row.screen.split(' ; ').some((part) => screenOf(part) === screen))
      for (const r of row.roles) found.add(r);
  return found;
}

describe('parcours.md : rôles et écrans d’arrivée', () => {
  it('mène chaque tâche à un écran que l’un des rôles du profil peut ouvrir', () => {
    const problems: string[] = [];
    for (const profile of PROFILES) {
      const roles = profileRoles(profile);
      expect(roles.length, `${profile} : rôles`).toBeGreaterThan(0);
      for (const r of journeyOf(profile).rows) {
        const allowed = arrivalRoles(r[4]!);
        if (allowed.size === 0) problems.push(`${profile}, ${r[0]} : « ${r[4]} » sans rôle connu`);
        else if (!roles.some((role) => allowed.has(role)))
          problems.push(
            `${profile}, ${r[0]} : « ${r[4]} » n’est ouvert qu’à ${[...allowed].join(', ')}`,
          );
      }
    }
    expect(problems).toEqual([]);
  });
});

describe('parcours.md : objectifs mesurables du § 5.2', () => {
  const objectives = table(journeys, ['Objectif', 'Mesure', 'Cible', 'Résultat', 'Détail']).rows;
  const reach = journeyOf('Atteindre un ticket');
  const keyboard = journeyOf('Sans souris');
  const health = journeyOf('Santé et couverture');

  it('atteint tout ticket en 3 actions au plus, la palette par la clé en 2', () => {
    expect(reach.header).toEqual(['Départ', 'Étapes', 'Actions', 'Écran d’arrivée']);
    for (const r of reach.rows) {
      expect(Number(r[2]), `${r[0]} : actions`).toBe(steps(r[1]!));
      expect(Number(r[2]), `${r[0]} : au plus 3 actions`).toBeLessThanOrEqual(3);
      expect(r[3], `${r[0]} : arrivée`).toBe('Fiche ticket');
    }
    const palette = reach.rows.find((r) => r[0] === 'N’importe quel écran, clé connue');
    expect(palette?.[1]).toMatch(/^`Ctrl\+K`/);
    expect(Number(palette?.[2])).toBe(2);
    const word = reach.rows.find((r) => r[0] === 'N’importe quel écran, mot du titre');
    expect(word?.[1], 'le choix du résultat compte').toMatch(/flèches/);
    expect(Number(word?.[2])).toBe(3);
    for (const r of reach.rows)
      expect(r[1], `${r[0]} : ne suppose pas le premier résultat`).not.toMatch(/premier/);
    expect(Number(objectives[0]![3])).toBe(Math.max(...reach.rows.map((r) => Number(r[2]))));
  });

  it('fait sans souris créer, assigner, changer d’état, lier et saisir du temps', () => {
    expect(keyboard.header).toEqual(['Tâche', 'Étapes', 'Actions', 'Souris']);
    expect(keyboard.rows.map((r) => r[0])).toEqual([
      'Créer un ticket',
      'Assigner à une autre personne',
      'Changer d’état',
      'Lier à un autre ticket',
      'Saisir du temps',
    ]);
    for (const r of keyboard.rows) {
      expect(r[3], `${r[0]} : souris`).toBe('non');
      expect(Number(r[2]), `${r[0]} : actions`).toBe(steps(r[1]!));
    }
    expect(Number(objectives[1]![3])).toBe(keyboard.rows.filter((r) => r[3] === 'non').length);
    expect(keyboard.rows.find((r) => r[0] === 'Saisir du temps')?.[1]).toMatch(/^`H` ›/);
  });

  it('garde la même structure pour tous les projets : chaque entrée du rail du projet a une adresse /p/:p/… qui est une route', () => {
    const project = table(urls, ['Entrée', 'Adresse', 'Module']).rows;
    const common = project.filter((r) => /^`\/p\/:p(\/|`)/.test(r[1]!) && matchesRoute(r[1]!));
    expect(Number(objectives[2]![3]), 'objectif 3 : entrées communes').toBe(common.length);
    expect(common.length, 'toutes les entrées du rail du projet sont communes').toBe(
      project.length,
    );
    expect(new Set(project.map((r) => r[1])).size, 'adresses distinctes').toBe(project.length);
    expect(project.map((r) => r[0])).toEqual(PROJECT_RAIL);
  });

  it('lit la santé et la couverture sans action ni export une fois dans le projet', () => {
    expect(health.header).toEqual(['Information', 'Étapes', 'Actions', 'Export']);
    for (const r of health.rows) {
      expect(r[3], `${r[0]} : export`).toBe('non');
      expect(Number(r[2]), `${r[0]} : actions`).toBe(steps(r[1]!));
    }
    const direct = health.rows.filter((r) =>
      ['Santé du projet', 'Couverture de traçabilité'].includes(r[0]!),
    );
    expect(direct.length).toBe(2);
    expect(Number(objectives[3]![3])).toBe(Math.max(...direct.map((r) => Number(r[2]))));
    for (const r of health.rows)
      expect(Number(r[2]), `${r[0]} : 2 actions au plus`).toBeLessThanOrEqual(2);
    const arrival = journeyOf('Chef de projet').rows.find(
      (r) => r[0] === 'Savoir où en est un projet',
    );
    expect(Number(arrival?.[3]), 'arrivée dans le projet').toBe(1);
    expect(arrival?.[4]).toBe('Vue d’ensemble du projet');
  });

  it('déclare les raccourcis employés, `H` étant la seule touche ajoutée au prompt', () => {
    const rows = table(journeys, ['Touche', 'Action', 'Origine']).rows;
    const keys = rows.map((r) => unquote(r[0]!));
    expect(new Set(keys).size, 'touche en double').toBe(keys.length);
    expect(
      rows
        .filter((r) => r[2]!.startsWith('prompt'))
        .map((r) => unquote(r[0]!))
        .sort(),
    ).toEqual(['N', 'E', 'C', 'L', 'T', 'A', 'M', 'J', 'K', 'X', 'G', '/', '?', 'Ctrl+K'].sort());
    expect(rows.filter((r) => r[2] === 'ajoutée').map((r) => unquote(r[0]!))).toEqual(['H']);
  });

  it('déclare toute touche citée, où qu’elle soit citée, et ne déclare aucune touche du système qui ne soit citée', () => {
    const shortcuts = table(journeys, ['Touche', 'Action', 'Origine']).rows.map((r) =>
      unquote(r[0]!),
    );
    const system = table(journeys, ['Touche', 'Action', 'Contexte']).rows.map((r) =>
      unquote(r[0]!),
    );
    expect(new Set([...shortcuts, ...system]).size, 'touche déclarée deux fois').toBe(
      shortcuts.length + system.length,
    );
    // Hors des deux tableaux de touches : le reste du fichier, tableaux de tâches et texte courant.
    const body = journeysText.split(/^## Raccourcis$/m)[0]!;
    const cited = new Set<string>();
    for (const m of body.matchAll(/`([^`\n]+)`/g)) {
      const span = m[1]!;
      if (
        /^athena-[a-z-]+$/.test(span) ||
        /\.(md|ts)$/.test(span) ||
        (span.startsWith('/') && span.length > 1)
      )
        continue;
      if (span === '›' || span === '—') continue;
      cited.add(span);
    }
    const declaredKeys = new Set([...shortcuts, ...system]);
    expect(
      [...cited].filter((k) => !declaredKeys.has(k)),
      'touches citées sans être déclarées',
    ).toEqual([]);
    expect(
      system.filter((k) => !cited.has(k)),
      'touches du système déclarées sans être citées',
    ).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------------------------------------------
// Besoins d'API

function needSection(id: string): string {
  const m = new RegExp(`^## ${id} :[^\\n]*\\n([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, 'm').exec(
    needsText,
  );
  expect(m, `${id} absent de besoins-api.md`).not.toBeNull();
  return m![1]!;
}

const idsIn = (text: string): string[] =>
  [...text.matchAll(/`([A-Z][A-Za-z]+_[A-Za-z]+)`/g)].map((m) => m[1]!);

describe('besoins-api.md : rôles et modules', () => {
  it('B-03 est une hypothèse de déploiement que le realm de développement vérifie', () => {
    const text = needSection('B-03');
    expect(text).toMatch(/^- Statut : hypothèse retenue$/m);
    const realm = JSON.parse(readFileSync(REALM, 'utf8')) as {
      users: { username: string; realmRoles: string[] }[];
    };
    const pm = realm.users.find((u) => u.username === 'pm.dev');
    expect(pm?.realmRoles, 'pm.dev porte les deux rôles').toEqual(
      expect.arrayContaining(['athena-pm', 'athena-team-member']),
    );
    expect(urlsText).not.toMatch(/B-03/);
    for (const row of inventoryRows)
      if (row.roles.includes('team-member'))
        expect(row.roles, `${row.id} : pm hérite de team-member`).toContain('pm');
  });

  it('B-07 décrit le module ppm.capacity toujours actif comme une tâche back-end, traitée au commit dc9b161', () => {
    const text = needSection('B-07');
    expect(text).toContain('ppm.capacity');
    expect(text).toContain('feature.service.ts');
    expect(text).toMatch(/^- Statut : traité \(commit dc9b161\)$/m);
  });

  it('B-04 ne cite que des opérations que le rôle finance ne peut pas appeler', () => {
    const listed = idsIn(needSection('B-04'));
    expect(listed.length).toBeGreaterThan(0);
    for (const id of listed) {
      expect(roleOf.has(id), `${id} inconnue de l’inventaire`).toBe(true);
      expect(roleOf.get(id), `${id} : finance y a accès`).not.toContain('finance');
    }
  });

  it('B-05 ne cite que des écritures que le directeur ne peut pas appeler', () => {
    const listed = idsIn(needSection('B-05'));
    expect(listed.length).toBeGreaterThan(0);
    for (const id of listed) {
      expect(roleOf.has(id), `${id} inconnue de l’inventaire`).toBe(true);
      expect(roleOf.get(id), `${id} : le directeur y a accès`).not.toContain('director');
    }
  });

  it('B-06 décrit l’archivage absent à partir de Notify_list et Notify_read', () => {
    const ids = idsIn(needSection('B-06'));
    expect(ids).toEqual(expect.arrayContaining(['Notify_list', 'Notify_read']));
  });

  it('numérote ses besoins sans doublon, chacun avec un statut', () => {
    const titles = [...needsText.matchAll(/^## (B-\d+) :/gm)].map((m) => m[1]!);
    expect(new Set(titles).size).toBe(titles.length);
    for (const id of titles)
      expect(needSection(id), `${id} : statut`).toMatch(
        /^- Statut : (à traiter|en cours|fait|hypothèse retenue|traité \(commit [0-9a-f]{7}\))$/m,
      );
  });
});
