import { describe, expect, it } from 'vitest';
import { fr } from '../../i18n/fr';
import { SCREEN_IDS, type ScreenId } from '../routes';
import { crumbsOf, type CrumbLabels } from './crumbs';

const labels: CrumbLabels = {
  ...fr.shell.bar,
  screens: fr.shell.screens,
  entries: fr.shell.rail.entries,
};
const everything = () => true;
const nothing = () => false;
const only =
  (...screens: ScreenId[]) =>
  (screen: ScreenId) =>
    screens.includes(screen);

const PROJECTS = [
  { key: 'ARI', name: 'Ariane' },
  { key: 'SAT1', name: 'Logiciel de vol' },
];
const TRACKERS = [
  { key: 'SRS', name: 'Exigences logicielles', category: 'engineering' },
  { key: 'BUG', name: 'Bugs', category: null },
];

const crumbs = (
  pathname: string,
  isDelivered: (screen: ScreenId) => boolean = everything,
  extra: Partial<Parameters<typeof crumbsOf>[0]> = {},
) => crumbsOf({ pathname, isDelivered, labels, projects: PROJECTS, trackers: TRACKERS, ...extra });
const texts = (items: ReturnType<typeof crumbs>) => items.map((item) => item.label);

describe('fil d’Ariane : pages globales', () => {
  it('Mon travail et les autres pages globales n’ont qu’un segment, la page courante', () => {
    expect(texts(crumbs('/'))).toEqual(['Mon travail']);
    expect(texts(crumbs('/projets'))).toEqual(['Projets']);
    expect(texts(crumbs('/notifications'))).toEqual(['Boîte de réception']);
    expect(texts(crumbs('/profil'))).toEqual(['Profil']);
    expect(texts(crumbs('/admin'))).toEqual(['Administration']);
    expect(texts(crumbs('/admin/modules'))).toEqual(['Administration']);
    expect(crumbs('/')[0]).not.toHaveProperty('href');
  });

  it('une adresse inconnue est une page introuvable', () => {
    expect(texts(crumbs('/nimporte/quoi'))).toEqual(['Page introuvable']);
    expect(texts(crumbs('/projets/en/trop'))).toEqual(['Page introuvable']);
  });

  it('un portefeuille : la liste puis sa clé, liens seulement si livrés', () => {
    const items = crumbs('/portefeuilles/OBS');
    expect(texts(items)).toEqual(['Portefeuilles', 'OBS']);
    expect(items[0]).toMatchObject({ href: '/portefeuilles' });
    expect(items[1]).toMatchObject({ mono: true });
    expect(crumbs('/portefeuilles/OBS', nothing)[0]).not.toHaveProperty('href');
  });

  it('une feuille de route, une revue ou une section : « OBS » n’est jamais la page courante', () => {
    const roadmap = crumbs('/portefeuilles/OBS/roadmap');
    expect(texts(roadmap)).toEqual(['Portefeuilles', 'OBS', 'Feuille de route']);
    expect(roadmap[1]).toMatchObject({ href: '/portefeuilles/OBS' });
    const review = crumbs('/portefeuilles/OBS/revues/R-12');
    expect(texts(review)).toEqual(['Portefeuilles', 'OBS', 'Revues', 'R-12']);
    expect(review[3]).toMatchObject({ mono: true });
    expect(review[1]).toHaveProperty('href');
    expect(review[2]).toMatchObject({ href: '/portefeuilles/OBS/revues' });
    const section = crumbs('/portefeuilles/OBS/jalons');
    expect(texts(section)).toEqual(['Portefeuilles', 'OBS', 'Jalons']);
    expect(section[1]).toHaveProperty('href');
  });

  it('les sections de portefeuille sont la liste fermée de urls.md, traduites par le dictionnaire ; une autre est introuvable', () => {
    const last = (section: string) => crumbs(`/portefeuilles/OBS/${section}`).at(-1)!.label;
    expect(
      Object.fromEntries(
        [
          'roadmap',
          'jalons',
          'gates',
          'risques',
          'actions',
          'alertes',
          'decisions',
          'instantanes',
          'revues',
          'dependances',
          'objectifs',
        ].map((section) => [section, last(section)]),
      ),
    ).toEqual({
      roadmap: 'Feuille de route',
      jalons: 'Jalons',
      gates: 'Gates',
      risques: 'Risques',
      actions: 'Actions',
      alertes: 'Alertes',
      decisions: 'Décisions',
      instantanes: 'Instantanés',
      revues: 'Revues',
      dependances: 'Dépendances',
      objectifs: 'Objectifs',
    });
    expect(last('budget-annuel')).toBe('Page introuvable');
    expect(last('constructor')).toBe('Page introuvable');
  });
});

describe('fil d’Ariane : pages de projet', () => {
  it('la vue d’ensemble : la liste des projets, la clé (mono) et la page courante', () => {
    const items = crumbs('/p/SAT1');
    expect(texts(items)).toEqual(['Projets', 'SAT1', 'Vue d’ensemble']);
    expect(items[0]).toMatchObject({ href: '/projets' });
    expect(items[1]).toMatchObject({ href: '/p/SAT1', mono: true });
    expect(items[2]).not.toHaveProperty('href');
  });

  it('la clé offre les autres projets, la page courante cochée par l’identifiant', () => {
    const project = crumbs('/p/SAT1/board')[1]!;
    expect(project.siblingsLabel).toBe('Changer de projet');
    expect(project.siblings).toEqual([
      { id: 'ARI', label: 'ARI · Ariane', href: '/p/ARI' },
      { id: 'SAT1', label: 'SAT1 · Logiciel de vol', href: '/p/SAT1' },
    ]);
    expect(project.id).toBe('SAT1');
  });

  it('chaque section de projet a son libellé', () => {
    const last = (path: string) => crumbs(path).at(-1)!.label;
    expect(last('/p/SAT1/fiche')).toBe('Fiche projet imprimable');
    expect(last('/p/SAT1')).toBe('Vue d’ensemble');
    expect(last('/p/SAT1/backlog')).toBe('Backlog');
    expect(last('/p/SAT1/board')).toBe('Board');
    // `/p/:p/board/:board` : le dernier segment est le board (sa clé sans la liste des boards)
    expect(last('/p/SAT1/board/sprint-3')).toBe('sprint-3');
    expect(crumbs('/p/SAT1/board/sprint-3').at(-1)).toMatchObject({
      id: 'board:sprint-3',
      mono: true,
    });
    expect(last('/p/SAT1/planning')).toBe('Planning');
    expect(last('/p/SAT1/trackers')).toBe('Trackers');
    expect(last('/p/SAT1/recherche')).toBe('Recherche');
    expect(last('/p/SAT1/parametres/general')).toBe('Paramètres');
    expect(last('/p/SAT1/parametres/trackers/BUG')).toBe('Paramètres');
  });

  it('un sprint : le Backlog, puis le sprint', () => {
    expect(texts(crumbs('/p/SAT1/sprints/12'))).toEqual(['Projets', 'SAT1', 'Backlog', 'Sprint']);
  });

  it('un document : les Documents, puis sa clé', () => {
    const items = crumbs('/p/SAT1/documents/URD');
    expect(texts(items)).toEqual(['Projets', 'SAT1', 'Documents', 'URD']);
    expect(items[2]).toMatchObject({ href: '/p/SAT1/documents' });
    expect(items[3]).toMatchObject({ mono: true });
  });

  it('un rapport : Rapports (lien dès que l’écran est livré, L47), puis le rapport', () => {
    const items = crumbs('/p/SAT1/rapports/tracabilite');
    expect(texts(items)).toEqual(['Projets', 'SAT1', 'Rapports', 'Traçabilité']);
    expect(items[2]).toMatchObject({ href: '/p/SAT1/rapports/avancement' });
    expect(crumbs('/p/SAT1/rapports/tracabilite', nothing)[2]).not.toHaveProperty('href');
    expect(texts(crumbs('/p/SAT1/rapports/inconnu')).at(-1)).toBe('Rapports');
  });

  it('une fiche de ticket : la clé du ticket en police à chasse fixe', () => {
    const items = crumbs('/p/SAT1/a/SAT1-REQ-0042');
    expect(texts(items)).toEqual(['Projets', 'SAT1', 'SAT1-REQ-0042']);
    expect(items[2]).toMatchObject({ mono: true });
  });

  it('une vue de tracker : le tracker (avec ses voisins) puis la vue, sans segment intermédiaire (planche Main)', () => {
    const items = crumbs('/p/SAT1/t/SRS/board');
    expect(texts(items)).toEqual(['Projets', 'SAT1', 'Exigences logicielles', 'Board']);
    expect(items[2]!.siblingsLabel).toBe('Changer de tracker');
    expect(items[2]!.siblings).toEqual([
      { id: 'SRS', label: 'Exigences logicielles', href: '/p/SAT1/t/SRS/board' },
      { id: 'BUG', label: 'Bugs', href: '/p/SAT1/t/BUG/board' },
    ]);
  });

  it('un tracker inconnu s’écrit par sa clé, une vue inconnue est le tableau', () => {
    const items = crumbs('/p/SAT1/t/XYZ/nimporte');
    expect(texts(items).slice(2)).toEqual(['XYZ', 'Tableau']);
  });

  it('une adresse de projet inconnue est une page introuvable sous le projet', () => {
    expect(texts(crumbs('/p/SAT1/nimporte'))).toEqual(['Projets', 'SAT1', 'Page introuvable']);
  });

  it('une clé de projet est décodée comme l’adresse la porte', () => {
    expect(texts(crumbs('/p/A%20B')).at(1)).toBe('A B');
  });
});

describe('fil d’Ariane : aucun lien ni sélecteur vers un écran qui n’est pas livré (règle 7)', () => {
  it('rien de livré : tout s’écrit en texte et aucun sélecteur n’est offert', () => {
    for (const path of [
      '/p/SAT1',
      '/p/SAT1/t/SRS/tableau',
      '/p/SAT1/a/SAT1-REQ-0042',
      '/portefeuilles/OBS',
    ]) {
      for (const item of crumbs(path, nothing)) {
        expect(item, `${path} : ${item.label}`).not.toHaveProperty('href');
        expect(item, `${path} : ${item.label}`).not.toHaveProperty('siblings');
      }
    }
  });

  it('la liste des projets livrée seule : seul le premier segment est un lien', () => {
    const items = crumbs('/p/SAT1/board', only('projects'));
    expect(items.map((item) => 'href' in item)).toEqual([true, false, false]);
    expect(items[1]).not.toHaveProperty('siblings');
  });

  it('la vue d’ensemble livrée : la clé du projet est un lien et son sélecteur apparaît', () => {
    const items = crumbs('/p/SAT1/board', only('overview'));
    expect(items[0]).toMatchObject({ href: '/p/SAT1' });
    expect(items[0]!.siblings).toHaveLength(2);
  });

  it('la racine « Projets » n’est écrite que si elle est un lien', () => {
    expect(texts(crumbs('/p/SAT1/board', nothing))).toEqual(['SAT1', 'Board']);
    expect(texts(crumbs('/p/SAT1/board', only('projects')))).toEqual(['Projets', 'SAT1', 'Board']);
  });

  it('un board nommé : « Board » mène à l’index et offre les autres boards, la page courante est nommée (L31)', () => {
    const boards = [
      { key: 'sprint-3', name: 'Sprint 3' },
      { key: 'backlog', name: 'Backlog V2.0' },
    ];
    const items = crumbs('/p/SAT1/board/sprint-3', everything, { boards });
    expect(texts(items)).toEqual(['Projets', 'SAT1', 'Board', 'Sprint 3']);
    const segment = items[2]!;
    expect(segment).toMatchObject({ href: '/p/SAT1/board', siblingsLabel: 'Changer de board' });
    expect(segment.siblings).toEqual([
      { id: 'sprint-3', label: 'Sprint 3', href: '/p/SAT1/board/sprint-3' },
      { id: 'backlog', label: 'Backlog V2.0', href: '/p/SAT1/board/backlog' },
    ]);
    expect(items[3]).not.toHaveProperty('href');
    expect(items[3]).not.toHaveProperty('siblings');
    // sans la liste des boards : la clé en mono, pas de sélecteur
    const bare = crumbs('/p/SAT1/board/sprint-3');
    expect(bare[2]).not.toHaveProperty('siblings');
    expect(bare[3]).toMatchObject({ label: 'sprint-3', mono: true });
    // écran board non livré : le segment « Board » n'est pas un lien
    expect(crumbs('/p/SAT1/board/sprint-3', only('projects'))[2]).not.toHaveProperty('href');
  });

  it('un seul projet : pas de sélecteur (rien à choisir)', () => {
    const items = crumbs('/p/SAT1', everything, { projects: [PROJECTS[1]!] });
    expect(items[1]).not.toHaveProperty('siblings');
    expect(crumbs('/p/SAT1', everything, { projects: null })[1]).not.toHaveProperty('siblings');
  });

  it('un seul tracker : pas de sélecteur', () => {
    const items = crumbs('/p/SAT1/t/SRS/tableau', everything, { trackers: [TRACKERS[0]!] });
    expect(items[2]).not.toHaveProperty('siblings');
  });

  it('le dernier segment n’est jamais un lien', () => {
    for (const screen of SCREEN_IDS) {
      const all = crumbs('/p/SAT1/t/SRS/tableau', only(screen));
      expect(all.at(-1)).not.toHaveProperty('href');
    }
    expect(crumbs('/projets')[0]).not.toHaveProperty('href');
  });
});
