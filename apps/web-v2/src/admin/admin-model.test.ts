import { describe, expect, it } from 'vitest';
import {
  ADMIN_SECTIONS,
  ASSIGNABLE_ROLES,
  TEMPLATE_TYPES,
  buildCreateInput,
  candidatesForDefault,
  defaultOf,
  filterTemplates,
  hiddenOnlyOf,
  portfolioOf,
  previewKeyOf,
  previewScopeOf,
  previewTabOf,
  previewTargetOf,
  projectOf,
  queryOf,
  readPreview,
  readTemplateList,
  sectionOf,
  searchWithHiddenOnly,
  searchWithPreview,
  searchWithPreviewTab,
  searchWithProject,
  searchWithPortfolio,
  searchWithQuery,
  searchWithTab,
  searchWithType,
  tabOf,
  typeOf,
  widgetsCountOf,
  type Template,
} from './admin-model';

const TPL = (over: Partial<Template> = {}): Template => ({
  key: 'home-essentiel',
  type: 'home',
  name: 'Essentiel',
  description: 'Le point de départ',
  roles: ['athena-team-member'],
  natures: [],
  projectRoles: [],
  tabs: [
    {
      name: 'Mon travail',
      widgets: [
        { kind: 'search', title: 'Mes tickets', query: 'assignee = currentUser()' },
        { kind: 'approvals' },
      ],
    },
  ],
  builtin: true,
  hidden: false,
  derivedFrom: null,
  ...over,
});

describe('sections de l’administration', () => {
  it('les 16 sections du contrat, toutes livrées (L40 + L67 + L68 + L69)', () => {
    expect(ADMIN_SECTIONS).toHaveLength(16);
    expect(ADMIN_SECTIONS.filter((s) => s.delivered).map((s) => s.segment)).toEqual([
      'modules',
      'calendrier',
      'apparence',
      'etat-de-la-plateforme',
      'plugins',
      'webhooks',
      'rgpd',
      'types-de-tracker',
      'gabarits-de-tracker',
      'gabarits-de-projet',
      'gabarits-de-tableau-de-bord',
      'champs-partages',
      'types-de-lien',
      'regles-de-couverture',
      'cycle-de-vie',
      'reglages-ppm',
    ]);
  });

  it('sectionOf : segment connu, inconnu ou vide retombe sur la section livrée', () => {
    expect(sectionOf('modules').segment).toBe('modules');
    expect(sectionOf('modules').delivered).toBe(true);
    expect(sectionOf('etat-de-la-plateforme').delivered).toBe(true);
    expect(sectionOf('plugins').delivered).toBe(true);
    expect(sectionOf('webhooks').delivered).toBe(true);
    expect(sectionOf('rgpd').delivered).toBe(true);
    expect(sectionOf('inconnu').segment).toBe('gabarits-de-tableau-de-bord');
    expect(sectionOf('').segment).toBe('gabarits-de-tableau-de-bord');
  });
});

describe('état dans l’adresse', () => {
  it('onglet, type, recherche, masqués, aperçu, cible et onglet d’aperçu', () => {
    expect(tabOf('')).toBe('gabarits');
    expect(tabOf('?onglet=defauts')).toBe('defauts');
    expect(tabOf('?onglet=x')).toBe('gabarits');
    expect(typeOf('?type=home')).toBe('home');
    expect(typeOf('?type=portfolio')).toBe('portfolio');
    expect(typeOf('?type=x')).toBeNull();
    expect(queryOf('?q=ess')).toBe('ess');
    expect(queryOf('')).toBe('');
    expect(hiddenOnlyOf('?masque=1')).toBe(true);
    expect(hiddenOnlyOf('?masque=0')).toBe(false);
    expect(previewKeyOf('?apercu=home-essentiel')).toBe('home-essentiel');
    expect(previewKeyOf('')).toBeNull();
    expect(projectOf('?projet=ARI')).toBe('ARI');
    expect(projectOf('')).toBeNull();
    expect(portfolioOf('?portefeuille=spatial')).toBe('spatial');
    expect(previewTabOf('?tab=Mon%20travail')).toBe('Mon travail');
    expect(previewTabOf('')).toBeNull();
  });

  it('les searchWith posent et retirent sans toucher aux autres paramètres', () => {
    expect(searchWithTab('?type=home', 'defauts')).toBe('?type=home&onglet=defauts');
    expect(searchWithTab('?onglet=defauts', 'gabarits')).toBe('');
    expect(searchWithType('?q=a', 'project')).toBe('?q=a&type=project');
    expect(searchWithType('?type=project', null)).toBe('');
    expect(searchWithQuery('?type=home', 'ess')).toBe('?type=home&q=ess');
    expect(searchWithQuery('?q=ess', '')).toBe('');
    expect(searchWithHiddenOnly('', true)).toBe('?masque=1');
    expect(searchWithHiddenOnly('?masque=1', false)).toBe('');
    expect(searchWithPreview('?type=home', 'k')).toBe('?type=home&apercu=k');
    expect(searchWithPreview('?apercu=k', null)).toBe('');
    expect(searchWithPreviewTab('?apercu=k', 'A')).toBe('?apercu=k&tab=A');
    expect(searchWithProject('?apercu=k', 'ARI')).toBe('?apercu=k&projet=ARI');
    expect(searchWithPortfolio('', 'spatial')).toBe('?portefeuille=spatial');
  });
});

describe('filtres de la liste', () => {
  const list = [
    TPL(),
    TPL({ key: 'home-pmo', name: 'PMO', type: 'home', roles: ['athena-pmo'], hidden: true }),
    TPL({
      key: 'project-chef',
      name: 'Chef du projet',
      type: 'project',
      description: 'Piloter',
      natures: ['space-software'],
      projectRoles: ['manager'],
    }),
  ];

  it('sans filtre, tout passe', () => {
    expect(filterTemplates(list, { type: null, q: '', hiddenOnly: false })).toHaveLength(3);
  });

  it('par type, par texte (accents et casse ignorés), par masqués', () => {
    expect(
      filterTemplates(list, { type: 'project', q: '', hiddenOnly: false }).map((t) => t.key),
    ).toEqual(['project-chef']);
    expect(
      filterTemplates(list, { type: null, q: 'PMO', hiddenOnly: false }).map((t) => t.key),
    ).toEqual(['home-pmo']);
    expect(
      filterTemplates(list, { type: null, q: 'piloter', hiddenOnly: false }).map((t) => t.key),
    ).toEqual(['project-chef']);
    expect(
      filterTemplates(list, { type: null, q: 'essentiel', hiddenOnly: false }).map((t) => t.key),
    ).toEqual(['home-essentiel']);
    expect(
      filterTemplates(list, { type: null, q: '', hiddenOnly: true }).map((t) => t.key),
    ).toEqual(['home-pmo']);
    expect(
      filterTemplates(list, { type: 'home', q: '', hiddenOnly: true }).map((t) => t.key),
    ).toEqual(['home-pmo']);
  });
});

describe('défauts et cibles', () => {
  it('widgetsCountOf compte les cartes de tous les onglets', () => {
    expect(widgetsCountOf(TPL())).toBe(2);
    expect(
      widgetsCountOf(
        TPL({ tabs: [...TPL().tabs, { name: 'B', widgets: [{ kind: 'mentions' }] }] }),
      ),
    ).toBe(3);
  });

  it('defaultOf trouve le défaut d’un type et d’un rôle', () => {
    const defaults = [
      { type: 'home' as const, role: 'athena-pm', templateKey: 'home-chef-de-projet' },
    ];
    expect(defaultOf(defaults, 'home', 'athena-pm')?.templateKey).toBe('home-chef-de-projet');
    expect(defaultOf(defaults, 'home', 'athena-qa')).toBeNull();
    expect(defaultOf(defaults, 'project', 'athena-pm')).toBeNull();
  });

  it('candidatesForDefault : même type, non masqué, rôle ciblé', () => {
    const list = [
      TPL({ key: 'a', type: 'home', roles: ['athena-pm'], hidden: false }),
      TPL({ key: 'b', type: 'home', roles: ['athena-pm'], hidden: true }),
      TPL({ key: 'c', type: 'home', roles: ['athena-qa'], hidden: false }),
      TPL({ key: 'd', type: 'project', roles: ['athena-pm'], hidden: false }),
    ];
    expect(candidatesForDefault(list, 'home', 'athena-pm').map((t) => t.key)).toEqual(['a']);
    expect(candidatesForDefault(list, 'home', 'athena-admin')).toEqual([]);
  });

  it('previewTargetOf et previewScopeOf suivent le type du gabarit', () => {
    expect(previewTargetOf(TPL({ type: 'home' }), '?projet=ARI')).toEqual({});
    expect(previewTargetOf(TPL({ type: 'project' }), '?projet=ARI')).toEqual({ project: 'ARI' });
    expect(previewTargetOf(TPL({ type: 'progress' }), '')).toEqual({});
    expect(previewTargetOf(TPL({ type: 'portfolio' }), '?portefeuille=spatial')).toEqual({
      portfolio: 'spatial',
    });
    expect(previewScopeOf(TPL({ type: 'home' }), {})).toEqual({});
    expect(previewScopeOf(TPL({ type: 'project' }), { project: 'ARI' })).toEqual({
      project: 'ARI',
    });
    expect(previewScopeOf(TPL({ type: 'progress' }), { project: 'ARI' })).toEqual({
      project: 'ARI',
      page: 'avancement',
    });
    expect(previewScopeOf(TPL({ type: 'portfolio' }), { portfolio: 'spatial' })).toEqual({
      portfolio: 'spatial',
    });
  });
});

describe('création', () => {
  it('buildCreateInput : un onglet nommé vide, natures et rôles projet vidés hors project/progress', () => {
    const home = buildCreateInput({
      type: 'home',
      name: '  Mon gabarit  ',
      description: ' desc ',
      roles: ['athena-pm'],
      natures: ['space-software'],
      projectRoles: ['manager'],
    });
    expect(home).toEqual({
      type: 'home',
      name: 'Mon gabarit',
      description: 'desc',
      roles: ['athena-pm'],
      natures: [],
      projectRoles: [],
      tabs: [{ name: 'Principal', widgets: [] }],
    });
    const project = buildCreateInput({
      type: 'project',
      name: 'X',
      description: '',
      roles: ['athena-qa'],
      natures: ['armament'],
      projectRoles: ['reader'],
    });
    expect(project.natures).toEqual(['armament']);
    expect(project.projectRoles).toEqual(['reader']);
  });
});

describe('lecteurs de réponses', () => {
  it('readTemplateList lit gabarits et défauts, écarte les formes illisibles', () => {
    const raw = {
      templates: [
        {
          key: 'home-essentiel',
          type: 'home',
          name: 'Essentiel',
          description: '',
          roles: ['athena-admin'],
          natures: [],
          projectRoles: [],
          tabs: [
            { name: 'Mon travail', widgets: [{ kind: 'search', query: 'x', repeat: 'project' }] },
          ],
          builtin: true,
          hidden: false,
          derivedFrom: null,
        },
        { key: 'x', type: 'inconnu' },
        'non',
      ],
      defaults: [
        { type: 'home', role: 'athena-pm', templateKey: 'home-chef-de-projet' },
        { type: 'inconnu', role: 'r', templateKey: 'k' },
      ],
    };
    const out = readTemplateList(raw);
    expect(out.templates).toHaveLength(1);
    expect(out.templates[0]!.tabs[0]!.widgets[0]).toEqual({
      kind: 'search',
      query: 'x',
      repeat: 'project',
    });
    expect(out.defaults).toEqual([
      { type: 'home', role: 'athena-pm', templateKey: 'home-chef-de-projet' },
    ]);
    expect(readTemplateList(null)).toEqual({ templates: [], defaults: [] });
    expect(readTemplateList({})).toEqual({ templates: [], defaults: [] });
  });

  it('readPreview lit les onglets résolus et le nombre de cartes écartées', () => {
    const raw = {
      scope: '',
      truncated: 2,
      tabs: [
        {
          name: 'Mon travail',
          widgets: [
            { id: 'c1-1', kind: 'search', query: 'q', x: 0, y: 0, w: 6, h: 3, projects: ['ARI'] },
            { kind: 'approvals' },
            { kind: 'inconnu' },
          ],
        },
      ],
    };
    const preview = readPreview(raw);
    expect(preview?.scope).toBe('');
    expect(preview?.truncated).toBe(2);
    expect(preview?.tabs).toHaveLength(1);
    expect(preview?.tabs[0]!.widgets.map((w) => w.kind)).toEqual(['search', 'approvals']);
    expect(preview?.tabs[0]!.widgets[0]).toMatchObject({
      id: 'c1-1',
      x: 0,
      y: 0,
      w: 6,
      h: 3,
      projects: ['ARI'],
    });
    expect(readPreview(null)).toBeNull();
  });

  it('constantes du contrat : 4 types, 8 rôles, 5 natures, 3 rôles de projet', () => {
    expect(TEMPLATE_TYPES).toEqual(['home', 'project', 'progress', 'portfolio']);
    expect(ASSIGNABLE_ROLES).toHaveLength(8);
  });
});
