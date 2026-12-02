import { describe, expect, it } from 'vitest';
import {
  BRAND_ACCEPT,
  BRAND_SCOPES,
  BRAND_SCOPE_RE,
  ISO_DAYS,
  LIFECYCLE_CATEGORIES,
  MAX_BRAND_BYTES,
  MODULE_EFFECTS,
  ORG_MODULES,
  PPM_DEFAULTS_VIEW,
  THEME_NAME_RE,
  V2_THEMES,
  appearanceBodyOf,
  appearanceImpactOf,
  appearanceProblemsOf,
  brandEntryOf,
  brandFileProblemOf,
  brandImpactOf,
  brandImageUrlOf,
  calendarBodyOf,
  calendarImpactOf,
  calendarProblemsOf,
  calendarUnchanged,
  enabledModulesOf,
  featureBodyOf,
  isCalendarDate,
  lifecycleBodyOf,
  lifecycleImpactOf,
  lifecycleProblemsOf,
  lifecycleResetImpactOf,
  moduleImpactOf,
  ppmBodyOf,
  ppmImpactOf,
  ppmProblemsOf,
  readAppearance,
  readBrand,
  readCalendar,
  readFeatures,
  readLifecycle,
  readPpmSettings,
  type CalendarDraft,
  type LifecycleConfigView,
  type PpmSettingsView,
} from './l68-model';

// ————————————————————————————————————————————————————————————————————————————
// Modules

describe('modules (l68)', () => {
  it('la liste administable est les quatre modules d’organisation (ppm.capacity exclu, D-07)', () => {
    expect(ORG_MODULES).toEqual(['ppm.portfolios', 'ppm.roadmap', 'ppm.finance', 'ppm.demand']);
    expect(MODULE_EFFECTS['ppm.portfolios']).toContain('/capacite?onglet=equipes');
    expect(MODULE_EFFECTS['ppm.portfolios']).toContain('/charge');
    expect(MODULE_EFFECTS['ppm.roadmap']).toEqual([]);
  });

  it('readFeatures ne garde que les booléens', () => {
    expect(readFeatures({ 'ppm.finance': false, 'ui.v2': true, bruit: 'x' })).toEqual({
      'ppm.finance': false,
      'ui.v2': true,
    });
    expect(readFeatures(null)).toEqual({});
  });

  it('une clé absente vaut active', () => {
    expect(enabledModulesOf({})).toEqual([...ORG_MODULES]);
    expect(enabledModulesOf({ 'ppm.finance': false })).toEqual([
      'ppm.portfolios',
      'ppm.roadmap',
      'ppm.demand',
    ]);
  });

  it('moduleImpactOf : activer fait apparaître, désactiver fait disparaître', () => {
    const on = moduleImpactOf('ppm.finance', true);
    expect(on.appears).toEqual(['/finances', '/p/:p/rapports/finances']);
    expect(on.disappears).toEqual([]);
    const off = moduleImpactOf('ppm.finance', false);
    expect(off.disappears).toEqual(['/finances', '/p/:p/rapports/finances']);
    expect(off.appears).toEqual([]);
  });

  it('featureBodyOf refuse une clé hors liste (ppm.capacity, inconnu — `ui.v2` n’est plus une clé depuis L72)', () => {
    expect(featureBodyOf('ppm.finance', false)).toEqual({ enabled: false });
    expect(featureBodyOf('ui.v2', true)).toBeNull();
    expect(featureBodyOf('ppm.capacity', false)).toBeNull();
    expect(featureBodyOf('inconnu', true)).toBeNull();
  });
});

// ————————————————————————————————————————————————————————————————————————————
// Calendrier

describe('calendrier (l68)', () => {
  it('isCalendarDate accepte une date existante, refuse 2026-02-30 et le mauvais format', () => {
    expect(isCalendarDate('2026-01-31')).toBe(true);
    expect(isCalendarDate('2026-02-29')).toBe(false); // 2026 n'est pas bissextile
    expect(isCalendarDate('2028-02-29')).toBe(true);
    expect(isCalendarDate('31/01/2026')).toBe(false);
    expect(isCalendarDate('2026-13-01')).toBe(false);
  });

  it('readCalendar défensif : jours ISO triés dédoublonnés, fériés valides triés', () => {
    const view = readCalendar({
      workDays: [7, 1, 1, 3],
      holidays: [
        { day: '2026-05-01', label: 'Fête du travail' },
        { day: '2026-01-01', label: 'Jour de l’an' },
        { day: '2026-02-30', label: 'impossible' },
        { label: 'sans jour' },
      ],
    });
    expect(view.workDays).toEqual([1, 3, 7]);
    expect(view.holidays).toEqual([
      { day: '2026-01-01', label: 'Jour de l’an' },
      { day: '2026-05-01', label: 'Fête du travail' },
    ]);
    expect(readCalendar('non').workDays).toEqual([1, 2, 3, 4, 5]);
  });

  it('calendarProblemsOf : au moins un jour ouvré, pas de doublon, libellé 1..100', () => {
    const base: CalendarDraft = { workDays: [1], holidays: [] };
    expect(calendarProblemsOf(base)).toEqual([]);
    expect(calendarProblemsOf({ ...base, workDays: [] })).toContain('noWorkDay');
    expect(
      calendarProblemsOf({
        ...base,
        holidays: [
          { day: '2026-01-01', label: 'A' },
          { day: '2026-01-01', label: 'B' },
        ],
      }),
    ).toContain('duplicateDay');
    expect(
      calendarProblemsOf({ ...base, holidays: [{ day: '2026-01-01', label: '   ' }] }),
    ).toContain('emptyLabel');
    expect(
      calendarProblemsOf({ ...base, holidays: [{ day: '2026-01-01', label: 'x'.repeat(101) }] }),
    ).toContain('labelTooLong');
    expect(
      calendarProblemsOf({ ...base, holidays: [{ day: '2026-02-30', label: 'A' }] }),
    ).toContain('badDay');
  });

  it('calendarBodyOf : corps strict trié, null si invalide', () => {
    const draft: CalendarDraft = {
      workDays: [5, 1],
      holidays: [
        { day: '2026-05-01', label: ' Fête ' },
        { day: '2026-01-01', label: 'Jour de l’an' },
      ],
    };
    expect(calendarBodyOf(draft)).toEqual({
      workDays: [1, 5],
      holidays: [
        { day: '2026-01-01', label: 'Jour de l’an' },
        { day: '2026-05-01', label: 'Fête' },
      ],
    });
    expect(calendarBodyOf({ workDays: [], holidays: [] })).toBeNull();
  });

  it('calendarImpactOf : ajouts et retraits de jours et de fériés', () => {
    const before = readCalendar({
      workDays: [1, 2, 3],
      holidays: [{ day: '2026-01-01', label: 'Jour de l’an' }],
    });
    const impact = calendarImpactOf(before, {
      workDays: [2, 3, 4],
      holidays: [
        { day: '2026-01-01', label: 'Jour de l’an' },
        { day: '2026-05-01', label: 'Fête du travail' },
      ],
    });
    expect(impact.workDaysAdded).toEqual([4]);
    expect(impact.workDaysRemoved).toEqual([1]);
    expect(impact.holidaysAdded).toEqual([{ day: '2026-05-01', label: 'Fête du travail' }]);
    expect(impact.holidaysRemoved).toEqual([]);
    expect(calendarUnchanged(impact)).toBe(false);
    expect(calendarUnchanged(calendarImpactOf(before, before))).toBe(true);
  });

  it('ISO_DAYS vaut 1..7', () => {
    expect([...ISO_DAYS]).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
});

// ————————————————————————————————————————————————————————————————————————————
// Apparence

describe('apparence (l68)', () => {
  it('les thèmes de la v2 sont ceux de tokens-v2', () => {
    expect(V2_THEMES).toEqual(['encre', 'encre-contraste']);
    expect(THEME_NAME_RE.test('encre-contraste')).toBe(true);
    expect(THEME_NAME_RE.test('Athena')).toBe(false);
  });

  it('readAppearance défensif', () => {
    expect(readAppearance({ defaultTheme: 'encre', allowedThemes: ['encre'] })).toEqual({
      defaultTheme: 'encre',
      allowedThemes: ['encre'],
    });
    // « athena » reste un nom accepté par l'API (thème de la v1), mais pas un thème de la v2 proposé
    expect(readAppearance({ defaultTheme: 'athena', allowedThemes: ['athena', 3] })).toEqual({
      defaultTheme: 'athena',
      allowedThemes: ['athena'],
    });
    expect(readAppearance(null)).toEqual({ defaultTheme: '', allowedThemes: [] });
  });

  it('le thème par défaut doit être un thème de la v2 et, si la liste n’est pas vide, en faire partie', () => {
    expect(appearanceProblemsOf({ defaultTheme: 'encre', allowedThemes: [] })).toEqual([]);
    expect(appearanceProblemsOf({ defaultTheme: 'encre', allowedThemes: ['encre'] })).toEqual([]);
    expect(appearanceProblemsOf({ defaultTheme: 'athena', allowedThemes: [] })).toContain(
      'unknownDefault',
    );
    expect(
      appearanceProblemsOf({ defaultTheme: 'encre-contraste', allowedThemes: ['encre'] }),
    ).toContain('defaultNotAllowed');
    expect(
      appearanceProblemsOf({ defaultTheme: 'encre', allowedThemes: ['encre', 'athena'] }),
    ).toContain('unknownTheme');
  });

  it('appearanceBodyOf : corps strict, dédoublonné, null si invalide', () => {
    expect(appearanceBodyOf({ defaultTheme: 'encre', allowedThemes: ['encre', 'encre'] })).toEqual({
      defaultTheme: 'encre',
      allowedThemes: ['encre'],
    });
    expect(appearanceBodyOf({ defaultTheme: 'x', allowedThemes: [] })).toBeNull();
  });

  it('appearanceImpactOf : liste vide = tous les thèmes proposés', () => {
    const before = { defaultTheme: 'encre', allowedThemes: ['encre'] };
    const impact = appearanceImpactOf(before, {
      defaultTheme: 'encre-contraste',
      allowedThemes: [],
    });
    expect(impact.defaultChanged).toEqual({ from: 'encre', to: 'encre-contraste' });
    expect(impact.offeredAdded).toEqual(['encre-contraste']);
    expect(impact.offeredRemoved).toEqual([]);
    expect(impact.allOffered).toBe(true);
    expect(impact.unchanged).toBe(false);
    expect(appearanceImpactOf(before, before).unchanged).toBe(true);
  });
});

// ————————————————————————————————————————————————————————————————————————————
// Icône de marque

describe('icône de marque (l68)', () => {
  const entries = readBrand([
    {
      theme: '*',
      kind: 'mark',
      contentType: 'image/png',
      size: 1200,
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    {
      theme: 'encre',
      kind: 'logo',
      contentType: 'image/svg+xml',
      size: 800,
      updatedAt: '2026-01-02T00:00:00.000Z',
    },
    { theme: 'Invalide', kind: 'mark' },
    { theme: 'encre', kind: 'inconnu' },
  ]);

  it('les portées proposées sont * puis les thèmes de la v2', () => {
    expect(BRAND_SCOPES).toEqual(['*', 'encre', 'encre-contraste']);
    expect(BRAND_SCOPE_RE.test('*')).toBe(true);
    expect(BRAND_SCOPE_RE.test('encre-contraste')).toBe(true);
    expect(BRAND_SCOPE_RE.test('Encre')).toBe(false);
  });

  it('readBrand filtre les entrées illisibles et trie', () => {
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({ theme: '*', kind: 'mark' });
    expect(entries[1]).toMatchObject({ theme: 'encre', kind: 'logo' });
  });

  it('brandEntryOf : la sienne d’abord, sinon celle de *', () => {
    expect(brandEntryOf(entries, 'encre', 'mark')?.theme).toBe('*');
    expect(brandEntryOf(entries, 'encre', 'logo')?.theme).toBe('encre');
    expect(brandEntryOf(entries, 'encre-contraste', 'logo')).toBeNull();
  });

  it('brandImageUrlOf : adresse de lecture avec bust de cache, null sans entrée', () => {
    expect(brandImageUrlOf(entries, 'encre', 'mark')).toBe(
      '/v1/brand/*/mark?v=2026-01-01T00%3A00%3A00.000Z',
    );
    expect(brandImageUrlOf(entries, 'encre', 'logo')).toBe(
      '/v1/brand/encre/logo?v=2026-01-02T00%3A00%3A00.000Z',
    );
    expect(brandImageUrlOf(entries, 'encre-contraste', 'mark')).toBe(
      '/v1/brand/*/mark?v=2026-01-01T00%3A00%3A00.000Z',
    );
    expect(brandImageUrlOf([], 'encre', 'mark')).toBeNull();
  });

  it('brandFileProblemOf : type accepté et taille ≤ 64 Ko', () => {
    expect(brandFileProblemOf({ type: 'image/png', size: 100 })).toBeNull();
    expect(brandFileProblemOf({ type: 'image/svg+xml', size: MAX_BRAND_BYTES })).toBeNull();
    expect(brandFileProblemOf({ type: 'image/gif', size: 100 })).toBe('type');
    expect(brandFileProblemOf({ type: 'image/png', size: MAX_BRAND_BYTES + 1 })).toBe('size');
    expect(BRAND_ACCEPT).toContain('image/svg+xml');
  });

  it('brandImpactOf : upload remplace une image propre, remove non', () => {
    expect(brandImpactOf('upload', 'encre', 'logo', entries).replaced).toBe(true);
    expect(brandImpactOf('upload', 'encre', 'mark', entries).replaced).toBe(false); // c'est celle de *
    expect(brandImpactOf('remove', '*', 'mark', entries)).toEqual({
      action: 'remove',
      theme: '*',
      kind: 'mark',
      replaced: true,
    });
  });
});

// ————————————————————————————————————————————————————————————————————————————
// Cycle de vie

const baseConfig: LifecycleConfigView = {
  customized: true,
  states: [
    { key: 'idea', name: 'Idée', category: 'pipeline', position: 0, hidden: false },
    { key: 'in_progress', name: 'En cours', category: 'active', position: 1, hidden: false },
    { key: 'on_hold', name: 'Suspendu', category: 'suspended', position: 2, hidden: true },
    { key: 'completed', name: 'Terminé', category: 'closed', position: 3, hidden: false },
    { key: 'cancelled', name: 'Annulé', category: 'cancelled', position: 4, hidden: false },
    { key: 'archived', name: 'Archivé', category: 'archived', position: 5, hidden: false },
  ],
  transitions: [
    { from: 'idea', to: 'in_progress', roles: ['pmo'] },
    { from: 'in_progress', to: 'on_hold', roles: ['manager', 'pmo'] },
  ],
};

describe('cycle de vie (l68)', () => {
  it('readLifecycle défensif', () => {
    const view = readLifecycle({
      customized: true,
      states: [
        { key: 'idea', name: 'Idée', category: 'pipeline', hidden: false },
        { key: 'BAD KEY', name: 'x', category: 'zzz' },
      ],
      transitions: [
        { from: 'idea', to: 'in_progress', roles: ['pmo', 'admin'] },
        { from: '', to: 'x' },
      ],
    });
    expect(view.states).toHaveLength(1);
    expect(view.states[0]).toMatchObject({ key: 'idea', category: 'pipeline', position: 0 });
    expect(view.transitions).toEqual([{ from: 'idea', to: 'in_progress', roles: ['pmo'] }]);
    expect(readLifecycle(42)).toEqual({ states: [], transitions: [], customized: false });
  });

  it('lifecycleProblemsOf reprend les contrôles de l’API', () => {
    expect(lifecycleProblemsOf(baseConfig)).toEqual([]);
    const broken: LifecycleConfigView = {
      states: [
        { key: 'a', name: 'A', category: 'pipeline', position: 0, hidden: false },
        { key: 'a', name: 'A2', category: 'active', position: 1, hidden: false },
      ],
      transitions: [
        { from: 'a', to: 'a', roles: ['pmo'] },
        { from: 'a', to: 'a', roles: ['pmo'] },
        { from: 'a', to: 'inconnu', roles: [] },
      ],
      customized: true,
    };
    const problems = lifecycleProblemsOf(broken);
    expect(problems).toContain('duplicateStateKey');
    expect(problems).toContain('selfTransition');
    expect(problems).toContain('duplicateTransition');
    expect(problems).toContain('unknownStateInTransition');
    expect(problems).toContain('emptyCategory'); // closed, cancelled, suspended, archived à découvert
  });

  it('lifecycleBodyOf : corps sans position, null si invalide', () => {
    const body = lifecycleBodyOf(baseConfig) as { states: unknown[]; transitions: unknown[] };
    expect(body.states[0]).toEqual({
      key: 'idea',
      name: 'Idée',
      category: 'pipeline',
      hidden: false,
    });
    expect(body.transitions).toContainEqual({ from: 'idea', to: 'in_progress', roles: ['pmo'] });
    expect(JSON.stringify(body)).not.toContain('position');
    expect(lifecycleBodyOf({ ...baseConfig, states: [] })).toBeNull();
  });

  it('lifecycleImpactOf : diff complet états et transitions', () => {
    const after: LifecycleConfigView = {
      ...baseConfig,
      states: [
        ...baseConfig.states.slice(0, 2).map((s, i) => ({
          ...s,
          position: i,
          name: s.key === 'in_progress' ? 'En développement' : s.name,
          hidden: s.key === 'in_progress' ? true : s.hidden,
        })),
        { key: 'done', name: 'Fait', category: 'closed', position: 2, hidden: false },
      ],
      transitions: [
        { from: 'idea', to: 'in_progress', roles: ['manager', 'pmo'] },
        { from: 'in_progress', to: 'done', roles: ['manager'] },
      ],
    };
    const impact = lifecycleImpactOf(baseConfig, after);
    expect(impact.statesAdded.map((s) => s.key)).toEqual(['done']);
    expect(impact.statesRemoved.map((s) => s.key)).toEqual([
      'on_hold',
      'completed',
      'cancelled',
      'archived',
    ]);
    expect(impact.statesRenamed).toEqual([
      { key: 'in_progress', from: 'En cours', to: 'En développement' },
    ]);
    expect(impact.statesHiddenChanged).toEqual([{ key: 'in_progress', hidden: true }]);
    expect(impact.transitionsAdded).toEqual([
      { from: 'in_progress', to: 'done', roles: ['manager'] },
    ]);
    expect(impact.transitionsRemoved).toEqual([
      { from: 'in_progress', to: 'on_hold', roles: ['manager', 'pmo'] },
    ]);
    expect(impact.transitionsRolesChanged).toEqual([
      { from: 'idea', to: 'in_progress', added: ['manager'], removed: [] },
    ]);
    expect(impact.unchanged).toBe(false);
    expect(lifecycleImpactOf(baseConfig, baseConfig).unchanged).toBe(true);
  });

  it('lifecycleResetImpactOf : tout part vers la configuration d’origine', () => {
    const impact = lifecycleResetImpactOf(baseConfig);
    expect(impact.statesRemoved.map((s) => s.key)).toHaveLength(6);
    expect(impact.transitionsRemoved).toHaveLength(2);
  });

  it('les catégories sont les six de l’API', () => {
    expect([...LIFECYCLE_CATEGORIES]).toEqual([
      'pipeline',
      'active',
      'suspended',
      'closed',
      'cancelled',
      'archived',
    ]);
  });
});

// ————————————————————————————————————————————————————————————————————————————
// Réglages PPM

describe('réglages PPM (l68)', () => {
  it('readPpmSettings : défauts de l’API sans ligne, sinon valeurs lues', () => {
    expect(readPpmSettings(null)).toEqual(PPM_DEFAULTS_VIEW);
    expect(
      readPpmSettings({ workdayMinutes: 480, snapshotReviewRetentionMonths: null, junk: 1 }),
    ).toMatchObject({ workdayMinutes: 480, snapshotReviewRetentionMonths: null });
  });

  it('ppmProblemsOf : bornes du schéma zod', () => {
    expect(ppmProblemsOf(PPM_DEFAULTS_VIEW)).toEqual([]);
    expect(ppmProblemsOf({ ...PPM_DEFAULTS_VIEW, workdayMinutes: 0 })).toContain('outOfRange');
    expect(ppmProblemsOf({ ...PPM_DEFAULTS_VIEW, workdayMinutes: 1441 })).toContain('outOfRange');
    expect(ppmProblemsOf({ ...PPM_DEFAULTS_VIEW, overloadPercent: 99 })).toContain('outOfRange');
    expect(ppmProblemsOf({ ...PPM_DEFAULTS_VIEW, overloadPercent: 301 })).toContain('outOfRange');
    expect(ppmProblemsOf({ ...PPM_DEFAULTS_VIEW, snapshotWeeklyRetentionWeeks: 521 })).toContain(
      'outOfRange',
    );
    expect(ppmProblemsOf({ ...PPM_DEFAULTS_VIEW, snapshotReviewRetentionMonths: 601 })).toContain(
      'outOfRange',
    );
    expect(ppmProblemsOf({ ...PPM_DEFAULTS_VIEW, snapshotFrequency: 'daily' as never })).toContain(
      'badFrequency',
    );
  });

  it('ppmBodyOf : correctif partiel, seuls les champs changés partent', () => {
    const after: PpmSettingsView = {
      ...PPM_DEFAULTS_VIEW,
      workdayMinutes: 480,
      overloadPercent: 120,
    };
    expect(ppmBodyOf(PPM_DEFAULTS_VIEW, after)).toEqual({
      workdayMinutes: 480,
      overloadPercent: 120,
    });
    expect(ppmBodyOf(PPM_DEFAULTS_VIEW, PPM_DEFAULTS_VIEW)).toEqual({});
    expect(ppmBodyOf(PPM_DEFAULTS_VIEW, { ...PPM_DEFAULTS_VIEW, workdayMinutes: 0 })).toBeNull();
  });

  it('ppmImpactOf : un élément par champ changé', () => {
    const after: PpmSettingsView = {
      ...PPM_DEFAULTS_VIEW,
      snapshotReviewRetentionMonths: 12,
      statusNoteStaleDays: 45,
    };
    const impact = ppmImpactOf(PPM_DEFAULTS_VIEW, after);
    expect(impact.changes).toEqual([
      { field: 'snapshotReviewRetentionMonths', from: null, to: 12 },
      { field: 'statusNoteStaleDays', from: 30, to: 45 },
    ]);
    expect(impact.unchanged).toBe(false);
    expect(ppmImpactOf(PPM_DEFAULTS_VIEW, PPM_DEFAULTS_VIEW).unchanged).toBe(true);
  });
});
