import { describe, expect, it } from 'vitest';
import {
  EMPTY_META,
  metaChangesOf,
  metaDraftOf,
  metaPatchOf,
  metaProblems,
  phaseChangesOf,
  phaseDatesBodyOf,
  readLifecycle,
  readMetaView,
  readTemplatePhases,
  transitionBodyOf,
  type MetaView,
} from './project-general-model';

const META: MetaView = {
  plannedStart: '2026-01-05',
  plannedEnd: '2026-12-18',
  sponsorSubject: 'u-alice',
  sponsorName: 'Alice Martin',
  description: 'Refonte du portail.',
  capacityGranularity: 'week',
  updatedAt: '2026-11-02T10:00:00.000Z',
};

describe('informations générales (L75)', () => {
  it('lit la méta défensivement', () => {
    expect(readMetaView(null)).toEqual(EMPTY_META);
    expect(
      readMetaView({
        plannedStart: '2026-01-05',
        plannedEnd: 'demain',
        sponsorSubject: '',
        description: 42,
        capacityGranularity: 'day',
      }),
    ).toEqual({ ...EMPTY_META, plannedStart: '2026-01-05' });
  });

  it('ne garde que les champs changés, null pour un champ vidé', () => {
    const draft = metaDraftOf(META);
    expect(metaPatchOf(META, draft)).toBeNull();
    expect(
      metaPatchOf(META, { ...draft, sponsorSubject: '', capacityGranularity: 'month' }),
    ).toEqual({ sponsorSubject: null, capacityGranularity: 'month' });
    expect(metaPatchOf(META, { ...draft, plannedEnd: null })).toEqual({ plannedEnd: null });
  });

  it('refuse une fin avant le début et une description trop longue', () => {
    const draft = metaDraftOf(META);
    const reversed = { ...draft, plannedEnd: '2025-12-31' };
    expect(metaProblems(reversed)).toEqual(['order']);
    expect(metaPatchOf(META, reversed)).toBeNull();
    expect(metaProblems({ ...draft, description: 'x'.repeat(2001) })).toEqual(['description']);
  });

  it('décrit les changements dans l’ordre du formulaire', () => {
    const patch = { capacityGranularity: null, plannedStart: '2026-02-02', description: '' };
    expect(metaChangesOf(META, patch)).toEqual([
      { field: 'plannedStart', from: '2026-01-05', to: '2026-02-02' },
      { field: 'description', from: 'Refonte du portail.', to: null },
      { field: 'capacityGranularity', from: 'week', to: null },
    ]);
  });
});

const TEMPLATE = {
  templateKey: 'cycle-v',
  version: '2.1.0',
  phase: 'conception',
  phases: [
    {
      key: 'cadrage',
      name: 'Cadrage',
      review: 'revue-cadrage',
      offTemplate: false,
      record: {
        plannedStart: '2026-01-05',
        plannedEnd: '2026-02-27',
        reviewPlannedOn: '2026-02-26',
        reviewHeldOn: '2026-02-26',
        decision: 'go',
      },
    },
    { key: 'conception', name: 'Conception', review: '', offTemplate: false, record: {} },
    { key: 'ancienne', name: 'ancienne', review: '', offTemplate: true, record: null },
    { name: 'sans clé' },
    'illisible',
  ],
};

describe('phases du gabarit (L75)', () => {
  it('lit les phases et leurs dates, écarte une phase sans clé', () => {
    const view = readTemplatePhases(TEMPLATE);
    expect(view.templateKey).toBe('cycle-v');
    expect(view.version).toBe('2.1.0');
    expect(view.phase).toBe('conception');
    expect(view.phases.map((p) => p.key)).toEqual(['cadrage', 'conception', 'ancienne']);
    expect(view.phases[0]).toMatchObject({ decision: 'go', reviewHeldOn: '2026-02-26' });
    expect(view.phases[1]).toMatchObject({ plannedStart: null, decision: null });
    expect(view.phases[2]?.offTemplate).toBe(true);
    expect(readTemplatePhases(undefined)).toEqual({
      templateKey: null,
      version: null,
      phase: null,
      phases: [],
    });
  });

  it('envoie les seules dates changées et marque celles qui entrent dans l’historique', () => {
    const cadrage = readTemplatePhases(TEMPLATE).phases[0]!;
    const same = {
      plannedStart: cadrage.plannedStart,
      plannedEnd: cadrage.plannedEnd,
      reviewPlannedOn: cadrage.reviewPlannedOn,
    };
    expect(phaseDatesBodyOf(cadrage, same)).toBeNull();
    expect(phaseDatesBodyOf(cadrage, { ...same, plannedEnd: '2026-01-01' })).toBeNull();
    const body = phaseDatesBodyOf(cadrage, {
      ...same,
      plannedStart: '2026-01-12',
      plannedEnd: '2026-03-06',
    });
    expect(body).toEqual({ plannedStart: '2026-01-12', plannedEnd: '2026-03-06' });
    expect(phaseChangesOf(cadrage, body!)).toEqual([
      { field: 'plannedStart', from: '2026-01-05', to: '2026-01-12', historized: false },
      { field: 'plannedEnd', from: '2026-02-27', to: '2026-03-06', historized: true },
    ]);
  });
});

const LIFECYCLE = {
  state: { key: 'active', name: 'Actif', category: 'active' },
  next: [
    {
      to: 'suspended',
      name: 'Suspendu',
      category: 'suspended',
      permitted: true,
      reasonRequired: false,
    },
    {
      to: 'cancelled',
      name: 'Annulé',
      category: 'cancelled',
      permitted: true,
      reasonRequired: true,
    },
    { to: 'closed', name: 'Clos', category: 'closed', permitted: false, reasonRequired: false },
    { name: 'sans cible' },
  ],
  history: [
    { from: null, to: 'pipeline', reason: '', by: 'u-1', at: '2026-01-02T08:00:00.000Z' },
    {
      from: 'pipeline',
      to: 'active',
      reason: 'Lancement',
      by: 'u-1',
      at: '2026-01-05T08:00:00.000Z',
    },
    { reason: 'sans état' },
  ],
};

describe('cycle de vie (L75)', () => {
  it('lit l’état, les transitions et l’historique', () => {
    const view = readLifecycle(LIFECYCLE)!;
    expect(view.state).toEqual({ key: 'active', name: 'Actif', category: 'active' });
    expect(view.next.map((n) => n.to)).toEqual(['suspended', 'cancelled', 'closed']);
    expect(view.history).toHaveLength(2);
    expect(view.history[0]?.from).toBe('');
    expect(readLifecycle({ state: {} })).toBeNull();
    expect(readLifecycle('x')).toBeNull();
  });

  it('n’envoie qu’une transition permise, motif exigé vers une annulation', () => {
    const view = readLifecycle(LIFECYCLE)!;
    expect(transitionBodyOf(view, 'suspended', '  ')).toEqual({ to: 'suspended', reason: '' });
    expect(transitionBodyOf(view, 'closed', 'Fin')).toBeNull();
    expect(transitionBodyOf(view, 'inconnu', 'Fin')).toBeNull();
    expect(transitionBodyOf(view, 'cancelled', ' ')).toBeNull();
    expect(transitionBodyOf(view, 'cancelled', ' Budget retiré ')).toEqual({
      to: 'cancelled',
      reason: 'Budget retiré',
    });
    expect(transitionBodyOf(view, 'suspended', 'x'.repeat(501))).toBeNull();
  });
});
