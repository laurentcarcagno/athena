import { describe, expect, it } from 'vitest';
import type { RailEntry, RailSectionSpec } from '@athena/ui-v2';
import type { FeatureState } from '@athena/web-core';
import { fr } from '../i18n/fr';
import {
  buildRail,
  firstReport,
  globalRail,
  isUnder,
  moduleResolver,
  pinTarget,
  projectRail,
  railNeedsFeatures,
  railNeedsProject,
  type Pin,
  type ProjectData,
  type RailInput,
} from './rail-model';
import { rolesOf } from './roles';
import type { ProjectModule } from './routes';

const ready = (features: Record<string, boolean> = {}): FeatureState => ({
  status: 'ready',
  features,
});
const ALL_MODULES: ReadonlySet<ProjectModule> = new Set([
  'overview',
  'trackers',
  'planning',
  'traceability',
  'conformity',
  'documents',
  'code',
  'activity',
  'members',
]);
const PROJECT: ProjectData = {
  project: 'SAT1',
  modules: ALL_MODULES,
  trackers: [
    { key: 'SRS', name: 'Exigences logicielles', category: 'engineering' },
    { key: 'TSK', name: 'Tâches', category: 'development' },
    { key: 'RSK', name: 'Risques', category: 'management' },
    { key: 'ZZZ', name: 'Sans catégorie', category: null },
    { key: 'YYY', name: 'Catégorie inconnue', category: 'autre' },
  ],
};
const pin = (kind: Pin['kind'], ref: string, label = ref, project = 'SAT1'): Pin => ({
  id: `${kind}-${ref}`,
  kind,
  project,
  ref,
  label,
  favorite: false,
});

function input(
  over: Partial<RailInput> & { raw?: string[]; features?: FeatureState } = {},
): RailInput {
  const roles = rolesOf(over.raw ?? ['athena-pm', 'athena-team-member']);
  return {
    roles,
    pathname: '/',
    orgModule: moduleResolver(over.features ?? ready(), roles),
    isDelivered: () => true,
    labels: fr.shell.rail,
    pins: { favorites: [], recents: [] },
    project: null,
    ...over,
  };
}

const links = (sections: readonly RailSectionSpec[]): string[] =>
  sections.flatMap((s) => s.entries.filter((e) => e.kind === 'link').map((e) => e.label));
const entryNamed = (sections: readonly RailSectionSpec[], label: string): RailEntry | undefined =>
  sections.flatMap((s) => [...s.entries]).find((e) => e.label === label);

describe('rail global : rôle, module, écran livré', () => {
  it('chef de projet : les entrées du contrat dans l’ordre, Administration absente, Finances et Portefeuilles selon le rôle', () => {
    const { sections, footerSections } = globalRail(input());
    expect(links(sections)).toEqual([
      'Mon travail',
      'Boîte de réception',
      'Recherche',
      'Projets',
      'Portefeuilles',
      'Charge',
      'Capacité',
      'Finances',
    ]);
    expect(footerSections).toEqual([]);
  });

  it('administrateur : Administration est la seule entrée du pied', () => {
    const { footerSections } = globalRail(input({ raw: ['athena-admin'] }));
    expect(links(footerSections)).toEqual(['Administration']);
  });

  it('membre d’équipe : ni Portefeuilles, ni Charge, ni Finances, ni Administration', () => {
    const { sections, footerSections } = globalRail(input({ raw: ['athena-team-member'] }));
    expect(links(sections)).toEqual([
      'Mon travail',
      'Boîte de réception',
      'Recherche',
      'Projets',
      'Capacité',
    ]);
    expect(footerSections).toEqual([]);
  });

  it('manager : Charge, mais ni Portefeuilles ni Finances', () => {
    const { sections } = globalRail(input({ raw: ['athena-manager'] }));
    expect(links(sections)).toContain('Charge');
    expect(links(sections)).not.toContain('Portefeuilles');
    expect(links(sections)).not.toContain('Finances');
  });

  it('un module inactif retire ses entrées, sans décaler les autres', () => {
    const { sections } = globalRail(input({ features: ready({ 'ppm.finance': false }) }));
    expect(links(sections)).not.toContain('Finances');
    expect(links(sections)).toContain('Capacité');
    const off = globalRail(input({ features: ready({ 'ppm.portfolios': false }) }));
    expect(links(off.sections)).not.toContain('Portefeuilles');
    expect(links(off.sections)).not.toContain('Charge');
    expect(links(off.sections)).toContain('Finances');
  });

  it('ppm.capacity ne conditionne rien : la Capacité reste visible même si l’organisation le dit inactif', () => {
    const { sections } = globalRail(input({ features: ready({ 'ppm.capacity': false }) }));
    expect(links(sections)).toContain('Capacité');
  });

  it('compte finance seul : les modules ne sont pas lisibles (B-04), Mon travail, Portefeuilles et Finances sont montrés', () => {
    const { sections, footerSections } = globalRail(
      input({ raw: ['athena-finance'], features: { status: 'error' } }),
    );
    expect(links(sections)).toEqual(['Mon travail', 'Portefeuilles', 'Finances']);
    expect(footerSections).toEqual([]);
  });

  it('modules en chargement ou en panne (compte qui peut les lire) : les entrées de module ne sont pas montrées', () => {
    for (const state of [{ status: 'loading' }, { status: 'error' }] as FeatureState[]) {
      const { sections } = globalRail(input({ features: state }));
      expect(links(sections)).toEqual([
        'Mon travail',
        'Boîte de réception',
        'Recherche',
        'Projets',
        'Capacité',
      ]);
    }
  });

  it('aucun écran livré : aucune entrée visible, ni dans le rail ni dans les favoris, même pour un administrateur', () => {
    const none = input({
      raw: ['athena-admin'],
      isDelivered: () => false,
      pins: { favorites: [pin('project', 'SAT1')], recents: [pin('item', 'SAT1-REQ-0042')] },
      project: PROJECT,
      pathname: '/p/SAT1',
    });
    expect(buildRail(none)).toEqual({ sections: [], footerSections: [] });
  });

  it('un écran livré a son entrée, les autres non', () => {
    const only = input({
      raw: ['athena-admin'],
      isDelivered: (s) => s === 'work' || s === 'admin',
    });
    const { sections, footerSections } = globalRail(only);
    expect(links(sections)).toEqual(['Mon travail']);
    expect(links(footerSections)).toEqual(['Administration']);
  });

  it('une entrée est la page courante pour son adresse et celles qui lui sont rattachées ; Mon travail seulement sur /', () => {
    const current = (pathname: string) =>
      globalRail(input({ pathname })).sections.flatMap((s) =>
        s.entries.filter((e) => e.kind === 'link' && e.current).map((e) => e.label),
      );
    expect(current('/')).toEqual(['Mon travail']);
    expect(current('/projets')).toEqual(['Projets']);
    expect(current('/portefeuilles/SAT')).toEqual(['Portefeuilles']);
    expect(current('/profil')).toEqual([]);
    expect(current('/p/SAT1')).toEqual([]);
  });

  it('les compteurs passés par l’appelant s’affichent à droite de l’entrée, avec leur texte lu', () => {
    const { sections } = globalRail(
      input({ counts: { inbox: { value: 5, label: '5 non lus', tone: 'strong' } } }),
    );
    expect(entryNamed(sections, 'Boîte de réception')).toMatchObject({
      count: 5,
      countLabel: '5 non lus',
      countTone: 'strong',
    });
    expect(entryNamed(sections, 'Mon travail')).not.toHaveProperty('count');
  });
});

describe('favoris et récents', () => {
  it('chaque sorte de favori mène à son écran, adresse du contrat', () => {
    expect(pinTarget(pin('project', 'SAT1'))).toEqual({ href: '/p/SAT1', screen: 'overview' });
    expect(pinTarget(pin('tracker', 'SRS'))).toEqual({
      href: '/p/SAT1/t/SRS/tableau',
      screen: 'trackerViews',
    });
    // L'API stocke `TRACKER:identifiantDeVue` ; l'identifiant va dans `filtre` (urls.md).
    expect(pinTarget(pin('view', 'BUG:v1'))).toEqual({
      href: '/p/SAT1/t/BUG/tableau?filtre=v1',
      screen: 'trackerViews',
    });
    expect(pinTarget(pin('view', 'BUG:a:b'))).toEqual({
      href: '/p/SAT1/t/BUG/tableau?filtre=a%3Ab',
      screen: 'trackerViews',
    });
    expect(pinTarget(pin('view', 'SRS'))).toEqual({
      href: '/p/SAT1/t/SRS/tableau',
      screen: 'trackerViews',
    });
    expect(pinTarget(pin('item', 'SAT1-REQ-0042'))).toEqual({
      href: '/p/SAT1/a/SAT1-REQ-0042',
      screen: 'ticket',
    });
  });

  it('forment deux groupes nommés, placés après les entrées globales', () => {
    const { sections } = globalRail(
      input({
        pins: {
          favorites: [pin('project', 'SAT1', 'Logiciel de vol')],
          recents: [pin('item', 'SAT1-REQ-0042')],
        },
      }),
    );
    expect(sections.map((s) => s.label ?? s.id)).toEqual(['global', 'Favoris', 'Récents']);
    expect(links([sections[1]!])).toEqual(['Logiciel de vol']);
  });

  it('un projet et un ticket portent leur clé en identifiant, un tracker et une vue non', () => {
    const { sections } = globalRail(
      input({
        pins: {
          favorites: [
            pin('project', 'SAT1', 'Logiciel de vol'),
            pin('view', 'BUG:v1', 'Mes ouverts'),
          ],
          recents: [
            pin('item', 'SAT1-REQ-0042', 'Délai de reprise'),
            pin('tracker', 'SRS', 'Exigences'),
          ],
        },
      }),
    );
    expect(entryNamed(sections, 'Logiciel de vol')).toMatchObject({ identifier: 'SAT1' });
    expect(entryNamed(sections, 'Délai de reprise')).toMatchObject({
      identifier: 'SAT1-REQ-0042',
    });
    expect(entryNamed(sections, 'Mes ouverts')).not.toHaveProperty('identifier');
    expect(entryNamed(sections, 'Exigences')).not.toHaveProperty('identifier');
    expect(entryNamed(sections, 'Mes ouverts')).toMatchObject({
      href: '/p/SAT1/t/BUG/tableau?filtre=v1',
    });
  });

  it('un favori dont l’écran n’est pas livré n’est pas montré, un groupe vide non plus', () => {
    const { sections } = globalRail(
      input({
        isDelivered: (s) => s !== 'ticket',
        pins: { favorites: [], recents: [pin('item', 'SAT1-REQ-0042')] },
      }),
    );
    expect(sections.map((s) => s.id)).toEqual(['global']);
  });

  it('un favori n’est jamais la page courante : une seule page porte aria-current', () => {
    const { sections } = globalRail(
      input({
        pathname: '/p/SAT1',
        pins: { favorites: [pin('project', 'SAT1', 'Logiciel')], recents: [] },
      }),
    );
    expect(entryNamed(sections, 'Logiciel')).toMatchObject({ current: false });
  });
});

describe('rail du projet', () => {
  const projectInput = (over: Partial<RailInput> & { raw?: string[] } = {}) =>
    input({ project: PROJECT, pathname: '/p/SAT1', ...over });

  it('ses huit entrées dans l’ordre fixe, sous le titre du projet', () => {
    const [first] = projectRail(projectInput());
    expect(first?.label).toBe('Projet SAT1');
    expect(links([first!])).toEqual([
      'Vue d’ensemble',
      'Backlog',
      'Board',
      'Planning',
      'Trackers',
      'Documents',
      'Rapports',
      'Paramètres',
    ]);
    expect(first!.entries.map((e) => (e.kind === 'link' ? e.href : ''))).toEqual([
      '/p/SAT1',
      '/p/SAT1/backlog',
      '/p/SAT1/board',
      '/p/SAT1/planning',
      '/p/SAT1/trackers',
      '/p/SAT1/documents',
      '/p/SAT1/rapports/avancement',
      '/p/SAT1/parametres/general',
    ]);
  });

  it('un module inactif retire son entrée sans décaler les autres', () => {
    const modules = new Set<ProjectModule>([
      'overview',
      'trackers',
      'planning',
      'activity',
      'members',
    ]);
    const [first] = projectRail(projectInput({ project: { ...PROJECT, modules } }));
    expect(links([first!])).toEqual([
      'Vue d’ensemble',
      'Backlog',
      'Board',
      'Planning',
      'Trackers',
      'Rapports',
      'Paramètres',
    ]);
  });

  it('sans le module trackers, ni Backlog, Board, Trackers, ni la liste des trackers', () => {
    const modules = new Set<ProjectModule>(['overview', 'planning']);
    const sections = projectRail(projectInput({ project: { ...PROJECT, modules } }));
    expect(links(sections)).toEqual(['Vue d’ensemble', 'Planning', 'Rapports', 'Paramètres']);
    expect(sections.map((s) => s.id)).toEqual(['project']);
  });

  it('les trackers suivent, regroupés par catégorie dans l’ordre, les inconnus et les sans-catégorie sous « Autres »', () => {
    const sections = projectRail(projectInput());
    const trackers = sections.find((s) => s.id === 'trackers')!;
    expect(trackers.label).toBe('Trackers');
    expect(trackers.entries.map((e) => (e.kind === 'heading' ? `# ${e.label}` : e.label))).toEqual([
      '# Ingénierie',
      'Exigences logicielles',
      '# Développement',
      'Tâches',
      '# Pilotage',
      'Risques',
      '# Autres',
      'Sans catégorie',
      'Catégorie inconnue',
    ]);
    expect(trackers.entries.filter((e) => e.kind === 'link').every((e) => e.nested)).toBe(true);
    expect(entryNamed(sections, 'Exigences logicielles')).toMatchObject({
      href: '/p/SAT1/t/SRS/tableau',
    });
  });

  it('le tracker courant, et lui seul, est la page courante ; Trackers ne l’est que sur sa liste', () => {
    const sections = projectRail(projectInput({ pathname: '/p/SAT1/t/SRS/arbre' }));
    const current = sections.flatMap((s) =>
      s.entries.filter((e) => e.kind === 'link' && e.current).map((e) => e.label),
    );
    expect(current).toEqual(['Exigences logicielles']);
    const list = projectRail(projectInput({ pathname: '/p/SAT1/trackers' }));
    expect(entryNamed(list, 'Trackers')).toMatchObject({ current: true });
  });

  it('Rapports, Paramètres et Vue d’ensemble sont courants sur leurs adresses rattachées', () => {
    const current = (pathname: string) =>
      projectRail(projectInput({ pathname })).flatMap((s) =>
        s.entries.filter((e) => e.kind === 'link' && e.current).map((e) => e.label),
      );
    expect(current('/p/SAT1/rapports/risques')).toEqual(['Rapports']);
    expect(current('/p/SAT1/parametres/trackers/SRS')).toEqual(['Paramètres']);
    expect(current('/p/SAT1/fiche')).toEqual(['Vue d’ensemble']);
    expect(current('/p/SAT1/boardx')).toEqual([]);
  });

  it('finance seul n’a pas de rail de projet (B-04)', () => {
    expect(projectRail(projectInput({ raw: ['athena-finance'] }))).toEqual([]);
  });

  it('sans données du projet, aucun groupe', () => {
    expect(projectRail(input({ project: null }))).toEqual([]);
  });

  it('écran non livré : pas d’entrée ; les trackers attendent l’écran des vues', () => {
    const sections = projectRail(projectInput({ isDelivered: (s) => s !== 'trackerViews' }));
    expect(sections.map((s) => s.id)).toEqual(['project']);
    expect(
      projectRail(projectInput({ isDelivered: (s) => s === 'overview' }))[0]?.entries,
    ).toHaveLength(1);
  });

  it('encode la clé du projet dans les adresses', () => {
    const [first] = projectRail(projectInput({ project: { ...PROJECT, project: 'A B' } }));
    expect(first!.entries[0]).toMatchObject({ href: '/p/A%20B' });
  });

  it('buildRail : les groupes globaux d’abord, puis ceux du projet, Administration en pied', () => {
    const built = buildRail(projectInput({ raw: ['athena-admin'] }));
    expect(built.sections.map((s) => s.id)).toEqual(['global', 'project', 'trackers']);
    expect(links(built.footerSections)).toEqual(['Administration']);
  });
});

describe('rapports accessibles', () => {
  const none = () => false;
  it('le premier rapport ouvert à la personne, sinon aucun', () => {
    expect(firstReport(rolesOf(['athena-qa']), ALL_MODULES, none)).toBe('avancement');
    expect(firstReport(rolesOf(['athena-finance']), ALL_MODULES, none)).toBeUndefined();
    expect(firstReport(rolesOf(['athena-finance']), ALL_MODULES, () => true)).toBe('finances');
  });
});

describe('modules d’organisation', () => {
  it('prêts : faux explicite = inactif, clé absente = actif', () => {
    const resolve = moduleResolver(ready({ 'ppm.finance': false }), rolesOf(['athena-pm']));
    expect(resolve('ppm.finance')).toBe(false);
    expect(resolve('ppm.portfolios')).toBe(true);
  });

  it('inconnus : rien n’est supposé actif, sauf pour un compte qui ne peut pas les lire', () => {
    expect(moduleResolver({ status: 'loading' }, rolesOf(['athena-pm']))('ppm.finance')).toBe(
      false,
    );
    expect(moduleResolver({ status: 'error' }, rolesOf(['athena-finance']))('ppm.finance')).toBe(
      true,
    );
  });
});

describe('ce dont le rail dépend', () => {
  it('sans écran livré, ni interrupteurs ni projet à attendre', () => {
    expect(railNeedsFeatures(() => false)).toBe(false);
    expect(railNeedsProject(() => false)).toBe(false);
  });
  it('un écran de module livré demande les interrupteurs, un écran de projet les modules du projet', () => {
    expect(railNeedsFeatures((s) => s === 'finances')).toBe(true);
    expect(railNeedsFeatures((s) => s === 'work')).toBe(false);
    expect(railNeedsProject((s) => s === 'backlog')).toBe(true);
    expect(railNeedsProject((s) => s === 'trackerViews')).toBe(true);
    expect(railNeedsProject((s) => s === 'work')).toBe(false);
  });
});

describe('isUnder', () => {
  it('compare à la frontière d’un segment', () => {
    expect(isUnder('/p/A/board', '/p/A/board')).toBe(true);
    expect(isUnder('/p/A/board/x', '/p/A/board')).toBe(true);
    expect(isUnder('/p/A/boardx', '/p/A/board')).toBe(false);
  });
});
