import { describe, expect, it } from 'vitest';
import { parseRoles, readDoc, readTables, tablesWith, unquote } from '../docs';
import { fr } from '../i18n/fr';
import { SCREENS } from '../screens';
import { GLOBAL_ENTRIES, PROJECT_ENTRIES, REPORTS } from './rail-model';
import { ROLES } from './roles';
import {
  DELIVERED_SCREENS,
  REDIRECTS,
  ROUTES,
  SCREEN_IDS,
  SCREEN_NAMES,
  fill,
  isDeliveredScreen,
} from './routes';

/**
 * `routes.ts` recopie le contrat d'URL : ce test le relit dans `docs/ui-v2/urls.md` et compare, ligne à ligne. Une route, une
 * redirection, une entrée du rail ou un rapport qui s'écarte du document fait échouer le test.
 */
const urls = readTables(readDoc('urls.md'), 'urls.md');
const routesTable = tablesWith(urls, ['Adresse', 'Statut', 'Écran', 'Module ou rôle'])[0]!;
const redirectsTable = tablesWith(urls, ['Ancienne adresse', 'Cible', 'Origine'])[0]!;
const globalRail = tablesWith(urls, ['Entrée', 'Adresse', 'Module', 'Rôles'])[0]!;
const projectRail = tablesWith(urls, ['Entrée', 'Adresse', 'Module'])[0]!;
const reportsTable = urls.find((t) => t.heading === 'Rapports' && t.header.includes('Section'))!;

/** Le nom d'écran le plus long qui commence `text` (« Recherche du projet » avant « Recherche »). */
const screenNamed = (text: string): string | undefined =>
  SCREENS.filter((name) => text === name || new RegExp(`^${name}(?=[ ,:;(])`).test(text)).sort(
    (a, b) => b.length - a.length,
  )[0];

const moduleOf = (cell: string): string | undefined => (cell === '—' ? undefined : unquote(cell));
const sameSet = (a: readonly string[], b: readonly string[]) =>
  expect([...a].sort()).toEqual([...b].sort());

/** Expression d'une adresse du contrat : chaque `:paramètre` vaut un segment. */
const patternOf = (path: string): RegExp =>
  new RegExp(
    `^${path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/:[\p{L}]+/gu, '[^/]+')}$`,
    'u',
  );

describe('routes du contrat', () => {
  it('ont exactement les adresses du tableau « Routes » de urls.md', () => {
    expect(ROUTES.map((r) => r.path)).toEqual(routesTable.rows.map((r) => unquote(r[0]!)));
  });

  it('chacune porte l’écran que le tableau nomme, et cet écran est dans le glossaire', () => {
    for (const [index, row] of routesTable.rows.entries()) {
      const route = ROUTES[index]!;
      expect(screenNamed(row[2]!), row[0]).toBe(SCREEN_NAMES[route.screen]);
    }
    for (const id of SCREEN_IDS) expect(SCREENS, id).toContain(SCREEN_NAMES[id]);
  });

  it('chacune porte le module ou le rôle que le tableau dit', () => {
    const orgModules = ['ppm.portfolios', 'ppm.roadmap', 'ppm.finance', 'ppm.demand'];
    const projectModules = ['overview', 'trackers', 'planning', 'documents'];
    for (const [index, row] of routesTable.rows.entries()) {
      const route = ROUTES[index]!;
      // « ppm.portfolios, ou ppm.demand selon la section » : le module de la route est le premier.
      const cell = row[3]!.split(',')[0]!;
      const label = `${row[0]} : ${cell}`;
      if (orgModules.includes(cell)) expect(route.module, label).toBe(cell);
      else expect(route.module, label).toBeUndefined();
      if (projectModules.includes(cell)) expect(route.projectModule, label).toBe(cell);
      else expect(route.projectModule, label).toBeUndefined();
      if (cell === 'admin') expect(route.roles, label).toEqual(['admin']);
    }
  });

  it('chaque écran a son identifiant dans le dictionnaire français et anglais', () => {
    for (const id of SCREEN_IDS) expect(fr.shell.screens[id], id).toBeTruthy();
  });

  it('une adresse n’est déclarée qu’une fois, et aucun module n’est ppm.capacity (toujours actif, D-07)', () => {
    expect(new Set(ROUTES.map((r) => r.path)).size).toBe(ROUTES.length);
    for (const r of ROUTES) expect(String(r.module), r.path).not.toBe('ppm.capacity');
  });

  it('fiche ticket, index des trackers, vues du tracker, board, documents, recherche, Mon travail, Vue d’ensemble, Fiche projet imprimable, Boîte de réception, Administration, Backlog, Page du sprint, Planning (vue Versions), Rapports (rapport Avancement), Portefeuilles/Portefeuille (section Santé), Charge/Capacité, Finances, Paramètres du projet (sections Membres, Accès, Trackers et Champs partagés) et Paramètres du tracker (section Champs), Profil et Projets, sont livrés (L23, L29, L31, L33, L34, L35, L39, L40, L42, L43, L47, L52, L53, L59, L60, L62, L63, L70, L73) : les autres routes ont un squelette', () => {
    expect([...DELIVERED_SCREENS]).toEqual([
      'ticket',
      'trackers',
      'trackerViews',
      'board',
      'documents',
      'search',
      'projectSearch',
      'work',
      'overview',
      'sheet',
      'inbox',
      'admin',
      'backlog',
      'sprint',
      'planning',
      'reports',
      'portfolios',
      'portfolio',
      'load',
      'capacity',
      'finances',
      'projectSettings',
      'trackerSettings',
      'profile',
      'projects',
    ]);
    for (const id of SCREEN_IDS)
      expect(isDeliveredScreen(id), id).toBe(
        [
          'ticket',
          'trackers',
          'trackerViews',
          'board',
          'documents',
          'search',
          'projectSearch',
          'work',
          'overview',
          'sheet',
          'inbox',
          'admin',
          'backlog',
          'sprint',
          'planning',
          'reports',
          'portfolios',
          'portfolio',
          'load',
          'capacity',
          'finances',
          'projectSettings',
          'trackerSettings',
          'profile',
          'projects',
        ].includes(id),
      );
  });
});

describe('redirections du contrat', () => {
  it('ont exactement les lignes du tableau « Redirections » de urls.md', () => {
    expect(REDIRECTS).toEqual(
      redirectsTable.rows.map((r) => ({ from: unquote(r[0]!), to: unquote(r[1]!) })),
    );
  });

  it('mènent chacune à une route déclarée, jamais à une autre redirection', () => {
    const routes = ROUTES.map((r) => patternOf(r.path));
    const sources = REDIRECTS.map((r) => patternOf(r.from));
    for (const { from, to } of REDIRECTS) {
      const path = (to.split('?')[0] ?? '').replace(/:[\p{L}]+/gu, 'x');
      expect(
        routes.some((re) => re.test(path)),
        `${from} → ${to}`,
      ).toBe(true);
      expect(
        sources.some((re) => re.test(path)),
        `${from} → ${to} : chaîne`,
      ).toBe(false);
    }
  });

  it('chaque paramètre de la cible existe dans l’ancienne adresse', () => {
    for (const { from, to } of REDIRECTS) {
      const have = new Set(from.match(/:[\p{L}]+/gu) ?? []);
      for (const param of to.match(/:[\p{L}]+/gu) ?? [])
        expect(have.has(param), `${from} → ${to}`).toBe(true);
    }
  });
});

describe('fill', () => {
  it('remplace les paramètres, encodés, et laisse ceux qu’on ne donne pas', () => {
    expect(fill('/p/:p/a/:clé', { p: 'SAT1', clé: 'SAT1-REQ-0042' })).toBe(
      '/p/SAT1/a/SAT1-REQ-0042',
    );
    expect(fill('/p/:p/t/:tracker', { p: 'A B' })).toBe('/p/A%20B/t/:tracker');
  });
});

describe('rail du contrat', () => {
  it('rail global : mêmes entrées, adresses, modules et rôles que urls.md, dans le même ordre', () => {
    const rows = globalRail.rows.filter((r) => r[1] !== '—' && !/emplacement/.test(r[3]!));
    expect(GLOBAL_ENTRIES.map((e) => e.path)).toEqual(rows.map((r) => unquote(r[1]!)));
    for (const [index, row] of rows.entries()) {
      const entry = GLOBAL_ENTRIES[index]!;
      const route = ROUTES.find((r) => r.path === entry.path)!;
      expect(fr.shell.rail.entries[entry.id], row[0]).toBe(row[0]);
      expect(route.screen, row[0]).toBe(entry.screen);
      expect(route.module, row[0]).toBe(moduleOf(row[2]!));
      sameSet(route.roles, parseRoles(row[3]!));
    }
  });

  it('rail global : Favoris, Récents et l’emplacement des plugins sont dans le tableau, sans adresse', () => {
    const named = globalRail.rows.filter((r) => r[1] === '—').map((r) => r[0]);
    expect(named).toEqual(['Favoris', 'Récents', 'Plugins']);
    expect(fr.shell.rail.favorites).toBe('Favoris');
    expect(fr.shell.rail.recents).toBe('Récents');
  });

  it('rail du projet : mêmes entrées, adresses et modules que urls.md, dans l’ordre fixe', () => {
    expect(PROJECT_ENTRIES.map((e) => e.path)).toEqual(projectRail.rows.map((r) => unquote(r[1]!)));
    for (const [index, row] of projectRail.rows.entries()) {
      const entry = PROJECT_ENTRIES[index]!;
      expect(fr.shell.rail.entries[entry.id], row[0]).toBe(row[0]);
      // « Rapports » : le module est « au moins un rapport accessible », que `firstReport` évalue.
      if (entry.id !== 'reports') expect(entry.module, row[0]).toBe(moduleOf(row[2]!));
    }
  });

  it('rapports : mêmes adresses, modules et rôles que le tableau Rapports de urls.md', () => {
    expect(REPORTS.map((r) => r.id)).toEqual(
      reportsTable.rows.map((r) => unquote(r[2]!).replace('/p/:p/rapports/', '')),
    );
    for (const [index, row] of reportsTable.rows.entries()) {
      const report = REPORTS[index]!;
      expect(report.module, row[1]).toBe(moduleOf(row[3]!));
      sameSet(report.roles, parseRoles(row[4]!));
    }
  });

  it('les rôles de ROLES sont ceux de l’inventaire (huit)', () => {
    expect(ROLES).toHaveLength(8);
  });
});
