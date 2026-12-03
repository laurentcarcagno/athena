// @vitest-environment jsdom
import { act, render, screen, waitFor } from '@testing-library/react';
import { setFeatures } from '@athena/web-core';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { readDoc, readTables, tablesWith, unquote, type Table } from '../docs';
import { SCREENS } from '../screens';
import { fr } from '../i18n/fr';
import { reloadSettings } from './keys/settings';
import { ROUTES, SCREEN_NAMES, fill } from './routes';
import { stubApi } from './test-world';

/**
 * Test exhaustif du contrat d'URL (`docs/ui-v2/urls.md`) : chaque adresse du document est ouverte dans l'application, et chacune
 * répond par son écran (jamais « Page introuvable ») ; chaque redirection aboutit à la destination que le document écrit, sans chaîne,
 * en remplaçant l'entrée de l'historique et en gardant la requête. Le document est lu ici : ajouter une ligne au contrat ajoute un
 * cas, et une ligne qu'aucune route ne sert fait échouer le test. `routes.test.ts` compare de son côté `routes.ts` au document ;
 * celui-ci joue le routeur.
 *
 * Un seul rendu de l'application, un compte administrateur, tous les modules actifs : on ne teste pas ici les refus (`Shell.test.tsx`,
 * `mobile.test.tsx`), seulement que l'adresse est servie. Le serveur, lui, est essayé en e2e (`urls.spec.ts` : le repli vers
 * `index.html` de chaque adresse profonde).
 */
const tables: readonly Table[] = readTables(readDoc('urls.md'), 'urls.md');

/** Le nom d'écran le plus long qui commence `text` (« Recherche du projet » avant « Recherche »). */
const screenNamed = (text: string): string | undefined =>
  SCREENS.filter((name) => text === name || new RegExp(`^${name}(?=[ ,:;(])`).test(text)).sort(
    (a, b) => b.length - a.length,
  )[0];

/** Des valeurs plausibles pour chaque paramètre du contrat ; `:s` dépend de la famille d'adresses. */
function sample(path: string): string {
  const section = path.includes('/parametres/:s/:tracker')
    ? 'trackers'
    : path.startsWith('/admin/')
      ? 'modules'
      : path.startsWith('/portefeuilles/')
        ? 'jalons'
        : 'general';
  return fill(path, {
    p: 'SAT1',
    clé: 'SAT1-REQ-0042',
    tracker: 'SRS',
    vue: 'tableau',
    r: 'avancement',
    s: section,
    board: 'principal',
    doc: 'd1',
    id: '7',
  });
}

interface Case {
  /** Adresse écrite dans le document, avec ses paramètres. */
  written: string;
  /** Adresse ouverte, paramètres remplacés. */
  address: string;
  screen: string;
  /** D'où vient la ligne, pour le message d'échec. */
  source: string;
}

/**
 * Les cellules « adresse » qui n'en sont pas une, et le disent : la liste est explicite, rien d'autre n'est écarté. Toute autre ligne
 * qui ne donne pas d'adresse, ou dont l'écran ne se résout pas, est consignée dans `skipped` et fait échouer le test.
 */
const NOT_AN_ADDRESS: readonly ((cell: string) => boolean)[] = [
  (cell) => cell === '—', // une entrée du rail sans écran (Favoris, Récents, Plugins)
  (cell) => cell === 'toute autre adresse', // « Page introuvable » : essayée à part
  (cell) => cell.startsWith('composant de '), // une barre qui vit dans d'autres écrans
];

/** Toutes les adresses que le document donne à ouvrir, une fois chacune, et les lignes qu'on n'a pas su ouvrir. */
function addresses(): { cases: Case[]; skipped: string[] } {
  const found = new Map<string, Case>();
  const skipped: string[] = [];
  const add = (written: string, screen: string | undefined, source: string) => {
    if (NOT_AN_ADDRESS.some((test) => test(written))) return;
    if (!written.startsWith('/')) {
      skipped.push(`${source} : « ${written} » n'est pas une adresse`);
      return;
    }
    if (screen === undefined) {
      skipped.push(`${source} : « ${written} » n'a pas d'écran qui se résout`);
      return;
    }
    const address = sample(written);
    if (!found.has(address)) found.set(address, { written, address, screen, source });
  };
  const named = (name: string): string | undefined =>
    (Object.values(SCREEN_NAMES) as string[]).includes(name) ? name : screenNamed(name);

  // Les entrées du rail : l'écran est celui de la route qui sert l'adresse.
  const served = (address: string) => {
    const path = address.split('?')[0]!;
    return ROUTES.find((route) =>
      new RegExp(`^${route.path.replace(/:[\p{L}]+/gu, '[^/]+')}$`, 'u').test(path),
    );
  };
  for (const table of tablesWith(tables, ['Adresse', 'Statut', 'Écran', 'Module ou rôle']))
    for (const row of table.rows) add(unquote(row[0]!), screenNamed(row[2]!), 'Routes');
  for (const table of tables) {
    // Les sections des écrans : « Écran | Section | Adresse | … ».
    if (
      table.header[0] === 'Écran' &&
      table.header[1] === 'Section' &&
      table.header[2] === 'Adresse'
    )
      for (const row of table.rows)
        add(unquote(row[2]!), named(row[0]!), `Sections, ${table.heading}`);
    // Les écrans et leur entrée du rail : « Écran | Adresse | Entrée du rail ».
    if (
      table.header[0] === 'Écran' &&
      table.header[1] === 'Adresse' &&
      table.header[2] === 'Entrée du rail'
    )
      for (const row of table.rows) {
        // « Versions », « Vue Arbre du tracker » : des vues d'un écran du glossaire, servies par la route de leur adresse.
        const listed = named(row[0]!);
        const route = served(sample(unquote(row[1]!)));
        const own =
          listed !== undefined && (Object.values(SCREEN_NAMES) as string[]).includes(listed);
        add(unquote(row[1]!), own ? listed : route ? SCREEN_NAMES[route.screen] : listed, 'Écrans');
      }
  }
  for (const table of tablesWith(tables, ['Entrée', 'Adresse', 'Module', 'Rôles']))
    for (const row of table.rows) {
      const route = served(sample(unquote(row[1]!)));
      add(unquote(row[1]!), route ? SCREEN_NAMES[route.screen] : undefined, 'Rail global');
    }
  for (const table of tablesWith(tables, ['Entrée', 'Adresse', 'Module']))
    for (const row of table.rows) {
      const route = served(sample(unquote(row[1]!)));
      add(unquote(row[1]!), route ? SCREEN_NAMES[route.screen] : undefined, 'Rail du projet');
    }
  return { cases: [...found.values()], skipped };
}

const redirects = (): { from: string; to: string }[] =>
  tablesWith(tables, ['Ancienne adresse', 'Cible', 'Origine'])[0]!.rows.map((row) => ({
    from: unquote(row[0]!),
    to: unquote(row[1]!),
  }));

const ALL_MODULES = [
  'overview',
  'trackers',
  'planning',
  'traceability',
  'conformity',
  'documents',
  'code',
  'activity',
  'members',
];
const originalMatchMedia = window.matchMedia;

/** Va à une adresse sans recharger : l'historique reçoit l'entrée, le routeur l'apprend par `popstate` (comme un retour arrière). */
async function go(address: string) {
  await act(async () => {
    window.history.pushState({}, '', address);
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
}

/** L'adresse courante de l'application (servie à la racine depuis L72). */
const here = () => `${window.location.pathname}${window.location.search}`;

/** Le titre du ticket que lit `test-world.ts` : le niveau 1 de la fiche ticket. */
const TICKET_TITLE = 'Délai de reprise';
/** Le nom du tracker SRS que lit `test-world.ts` : le niveau 1 de la vue du tracker livrée (L29). */
const TRACKER_TITLE = 'Exigences logicielles';

/** Le niveau 1 attendu pour un écran : celui de l'objet livré (fiche ticket L23, vue du tracker L29, vue d'ensemble L41), sinon le nom de l'écran. */
const PROJECT_TITLE = 'Projet SAT1';
const headingFor = (screen: string): string =>
  screen === fr.shell.screens.ticket
    ? TICKET_TITLE
    : screen === fr.shell.screens.trackerViews
      ? TRACKER_TITLE
      : screen === fr.shell.screens.overview
        ? PROJECT_TITLE
        : screen;
const heading = () => screen.queryByRole('heading', { level: 1 })?.textContent;

beforeAll(() => {
  window.matchMedia = (() => ({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
});
beforeEach(() => {
  localStorage.clear();
  reloadSettings();
  setFeatures(null);
  window.history.pushState({}, '', '/');
  vi.spyOn(window.navigator, 'languages', 'get').mockReturnValue(['fr-FR']);
  stubApi({ roles: ['athena-admin', 'athena-team-member'], modules: ALL_MODULES });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.matchMedia = originalMatchMedia;
});

describe('urls.md : chaque adresse répond', () => {
  const { cases, skipped } = addresses();

  it('aucune ligne du document n’est écartée en silence : chacune est ouverte, ou dite hors liste explicite', () => {
    expect(skipped).toEqual([]);
  });

  it('le document donne bien beaucoup d’adresses à ouvrir (routes, sections, rail)', () => {
    expect(cases.length).toBeGreaterThan(90);
    const sources = new Set(cases.map((c) => c.source.split(',')[0]));
    for (const source of ['Routes', 'Sections', 'Écrans'])
      expect(sources.has(source), source).toBe(true);
  });

  it('chaque adresse est servie par l’écran que le document nomme, avec son titre de niveau 1', async () => {
    render(<App />);
    await screen.findByRole('navigation', { name: fr.shell.rail.label });
    const failures: string[] = [];
    for (const c of cases) {
      await go(c.address);
      // La fiche ticket (L23) et la vue du tracker (L29) sont livrées : leur titre de niveau 1 est celui de l'objet.
      const expected = headingFor(c.screen);
      try {
        await waitFor(() => expect(heading()).toBe(expected), { timeout: 2000 });
      } catch {
        failures.push(
          `${c.address} (${c.source}) : « ${expected} » attendu, « ${heading()} » trouvé`,
        );
      }
      // Une route servie ne déplace pas l'adresse : pas de redirection cachée, pas de requête perdue.
      if (here() !== c.address)
        failures.push(`${c.address} (${c.source}) : l'adresse est devenue ${here()}`);
    }
    expect(failures).toEqual([]);
  }, 120_000);

  it('toute autre adresse affiche « Page introuvable » et propose de revenir', async () => {
    render(<App />);
    await screen.findByRole('navigation', { name: fr.shell.rail.label });
    for (const address of ['/n-existe-pas', '/p/SAT1/n-existe-pas', '/admin/a/b/c', '/p/SAT1/a']) {
      await go(address);
      await waitFor(() => expect(heading(), address).toBe(SCREEN_NAMES.notFound));
      expect(screen.getByRole('link', { name: /Revenir à Mon travail/ }), address).toBeTruthy();
    }
  });
});

describe('urls.md : chaque redirection aboutit', () => {
  const rows = redirects();

  /** La destination attendue : le chemin de `to` rempli, et la requête de `to` complétée par celle de l'ancienne adresse. */
  const expected = (to: string, extra: string): { path: string; query: URLSearchParams } => {
    const [path = '', query = ''] = to.split('?');
    const merged = new URLSearchParams(query);
    for (const [key, value] of new URLSearchParams(extra))
      if (!merged.has(key)) merged.append(key, value);
    return { path: sample(path), query: merged };
  };

  it.each(rows.map((r) => [r.from, r.to]))('%s mène à %s, sans chaîne', async (from, to) => {
    render(<App />);
    await screen.findByRole('navigation', { name: fr.shell.rail.label });
    await go('/projets');
    const entries = window.history.length;
    await go(sample(from));
    // Le routeur remplace l'entrée : l'ancienne adresse n'est pas gardée dans l'historique, Retour ne la rejoue pas.
    const target = expected(to, '');
    await waitFor(() =>
      expect(window.location.pathname.replace(/\/$/, '')).toBe(target.path.replace(/\/$/, '')),
    );
    expect(window.location.search === '' ? '' : window.location.search).toBe(
      target.query.size > 0 ? `?${target.query.toString()}` : '',
    );
    expect(
      window.history.length,
      'une entrée ajoutée par la navigation, aucune par la redirection',
    ).toBe(entries + 1);
    const route = ROUTES.find((r) =>
      new RegExp(`^${r.path.replace(/:[\p{L}]+/gu, '[^/]+')}$`, 'u').test(target.path),
    )!;
    // `?creer=1` (L74) ouvre une fenêtre à l'arrivée : la page dessous sort de l'arbre d'accessibilité, la fenêtre fait foi
    if (target.query.get('creer') === '1') expect(await screen.findByRole('dialog')).toBeTruthy();
    else await waitFor(() => expect(heading()).toBe(headingFor(SCREEN_NAMES[route.screen])));
  });

  it.each(rows.map((r) => [r.from, r.to]))(
    '%s garde la requête de l’ancienne adresse',
    async (from, to) => {
      render(<App />);
      await screen.findByRole('navigation', { name: fr.shell.rail.label });
      await go(`${sample(from)}?probe=1&ticket=SAT1-REQ-0042`);
      const target = expected(to, 'probe=1&ticket=SAT1-REQ-0042');
      await waitFor(() =>
        expect(window.location.pathname.replace(/\/$/, '')).toBe(target.path.replace(/\/$/, '')),
      );
      const search = new URLSearchParams(window.location.search);
      expect(search.get('probe')).toBe('1');
      expect(search.get('ticket')).toBe('SAT1-REQ-0042');
      // La requête de la cible l'emporte sur celle de l'ancienne adresse (`vue=versions`).
      for (const [key, value] of new URLSearchParams(to.split('?')[1] ?? ''))
        expect(search.get(key)).toBe(value);
    },
  );

  it('le document donne autant de redirections que routes.ts en sert', () => {
    expect(rows.length).toBeGreaterThanOrEqual(18);
  });
});

describe('urls.md : les valeurs de :vue', () => {
  it.each(['tableau', 'board', 'arbre', 'matrice', 'document', 'timeline', 'calendrier'])(
    '%s est servie telle quelle',
    async (vue) => {
      render(<App />);
      await screen.findByRole('navigation', { name: fr.shell.rail.label });
      await go(`/p/SAT1/t/SRS/${vue}`);
      // la vue du tracker est livrée (L29) : le niveau 1 est le nom du tracker (test-world.ts)
      await waitFor(() => expect(heading()).toBe(headingFor(SCREEN_NAMES.trackerViews)));
      expect(window.location.pathname).toBe(`/p/SAT1/t/SRS/${vue}`);
    },
  );

  it('une valeur inconnue mène à tableau, la requête gardée', async () => {
    render(<App />);
    await screen.findByRole('navigation', { name: fr.shell.rail.label });
    await go('/p/SAT1/t/SRS/graphique?filtre=v1');
    await waitFor(() => expect(window.location.pathname).toBe('/p/SAT1/t/SRS/tableau'));
    expect(window.location.search).toBe('?filtre=v1');
  });
});
