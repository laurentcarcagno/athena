import { describe, expect, it } from 'vitest';
import type { Hit } from '@athena/web-core';
import {
  activityTextOf,
  chartHrefOf,
  dayLabelOf,
  dueDateOf,
  fieldOf,
  formOf,
  partsOf,
  projectsParamOf,
  readActivity,
  rowsOfHits,
  type ActivityEntry,
} from './widget-model';
import type { Widget } from './dashboard-model';
import { fr } from '../i18n/fr';

const hit = (over: Partial<Hit> = {}): Hit => ({
  key: 'ARI-BUG-0001',
  project: 'ARI',
  tracker: 'BUG',
  title: 'Crash au démarrage',
  status: 'open',
  statusName: 'Ouvert',
  statusColor: 'blue',
  category: 'todo',
  values: {},
  version: 1,
  updatedAt: '2026-11-24T10:00:00.000Z',
  ...over,
});

describe('widget-model : liste et échéances', () => {
  it('dueDateOf lit la date la plus tardive des valeurs (rôle sémantique dueDate)', () => {
    expect(dueDateOf(hit({ values: { title: 'x', echeance: '2026-12-10' } }))).toBe('2026-12-10');
    expect(dueDateOf(hit({ values: { debut: '2026-11-01', echeance: '2026-12-10' } }))).toBe(
      '2026-12-10',
    );
    expect(dueDateOf(hit({ values: { severity: 3, title: 'x' } }))).toBeNull();
    expect(dueDateOf(hit({ values: { note: 'pas une date' } }))).toBeNull();
  });

  it('rowsOfHits garde l’ordre de la recherche et expose statut et échéance', () => {
    const rows = rowsOfHits([hit(), hit({ key: 'ARI-TSK-0002', values: { due: '2026-11-20' } })]);
    expect(rows.map((r) => r.key)).toEqual(['ARI-BUG-0001', 'ARI-TSK-0002']);
    expect(rows[1]!.due).toBe('2026-11-20');
    expect(rows[0]!.statusName).toBe('Ouvert');
  });

  it('dayLabelOf : échéance en jours relatifs (J-2, aujourd’hui, J+3), sinon temps écoulé', () => {
    const now = Date.parse('2026-11-26T12:00:00Z');
    const labels = {
      today: fr.dashboard.card.due.today,
      late: fr.dashboard.card.due.late,
      in: fr.dashboard.card.due.in,
      ago: () => 'il y a 2 h',
    };
    const row = (due?: string) => ({
      key: 'ARI-BUG-0001',
      project: 'ARI',
      title: 't',
      statusKey: 'open',
      statusName: 'Ouvert',
      statusColor: null,
      ...(due ? { due } : {}),
      updatedAt: '2026-11-26T10:00:00.000Z',
    });
    expect(dayLabelOf(row('2026-11-24'), now, labels)).toBe('J-2');
    expect(dayLabelOf(row('2026-11-26'), now, labels)).toBe('aujourd’hui');
    expect(dayLabelOf(row('2026-11-29'), now, labels)).toBe('J+3');
    expect(dayLabelOf(row(), now, labels)).toBe('il y a 2 h');
  });
});

describe('widget-model : graphique (anneau, barres, indicateur)', () => {
  const w: Widget = {
    id: 'c1',
    kind: 'chart',
    query: 'category != done ORDER BY updated desc',
    field: 'status',
    form: 'donut',
  };

  it('formOf et fieldOf : indicateur chiffré par défaut, `status` par défaut', () => {
    expect(formOf({ id: 'x', kind: 'chart' })).toBe('count');
    expect(formOf({ id: 'x', kind: 'chart', form: 'bars' })).toBe('bars');
    expect(fieldOf({ id: 'x', kind: 'chart' })).toBe('status');
  });

  it('partsOf : buckets + « autres », parts de 100, rangs de couleur 1 à 8 bouclés', () => {
    const parts = partsOf({
      field: 'status',
      total: 12,
      buckets: [
        { value: 'open', label: 'Ouvert', count: 7 },
        { value: 'review', label: 'En revue', count: 5 },
      ],
      others: 0,
    });
    expect(parts).toHaveLength(2);
    expect(parts[0]).toMatchObject({ key: 'open', count: 7, slot: 1 });
    expect(parts[0]!.share).toBeCloseTo((7 / 12) * 100);
    const withOthers = partsOf({
      field: 'status',
      total: 13,
      buckets: [{ value: 'open', label: 'Ouvert', count: 7 }],
      others: 6,
    });
    expect(withOthers[1]).toMatchObject({ key: '', count: 6, slot: 2 });
  });

  it('chartHrefOf : la source de la carte, restreinte à une valeur du champ quand une part est donnée', () => {
    const scope = {};
    expect(chartHrefOf(w, scope, 'ada')).toBe(
      `/recherche?atql=${encodeURIComponent('category != done ORDER BY updated desc')}`,
    );
    const one = chartHrefOf(w, scope, 'ada', 'open');
    const atql = new URL(`http://x${one}`).searchParams.get('atql')!;
    expect(atql).toContain('status = open');
    expect(atql).toContain('ORDER BY updated desc');
    // en projet : la recherche du projet
    expect(chartHrefOf(w, { project: 'ARI' }, 'ada', 'open')).toContain('/p/ARI/recherche?atql=');
  });
});

describe('widget-model : activité', () => {
  it('readActivity lit le fil, écarte les lignes illisibles, vaut null sinon', () => {
    const feed = readActivity({
      items: [
        {
          id: '1',
          kind: 'created',
          at: '2026-11-26T10:00:00.000Z',
          key: 'ARI-BUG-0001',
          tracker: 'BUG',
          actor: 'a',
          actorName: 'Alice',
          fields: [],
          from: null,
          to: null,
        },
        {
          id: '2',
          kind: 'transition',
          at: '2026-11-26T09:00:00.000Z',
          key: 'ARI-BUG-0002',
          tracker: 'BUG',
          actor: 'b',
          actorName: 'Bruno',
          fields: [],
          from: 'Ouvert',
          to: 'En revue',
        },
        { nope: true },
      ],
      next: 'x',
      people: [],
    });
    expect(feed).not.toBeNull();
    expect(feed!.items).toHaveLength(2);
    expect(feed!.next).toBe('x');
    expect(readActivity({})).toBeNull();
    expect(readActivity(null)).toBeNull();
  });

  it('activityTextOf : une phrase par genre, dans la langue de l’interface', () => {
    const L = fr.dashboard.card.activity;
    const base: ActivityEntry = {
      id: '1',
      kind: 'updated',
      at: '',
      key: 'ARI-BUG-0001',
      tracker: 'BUG',
      actorName: 'Alice',
      fields: ['severity', 'title'],
      from: null,
      to: null,
    };
    expect(activityTextOf({ ...base, kind: 'created' }, L)).toBe('Alice a ouvert ARI-BUG-0001');
    expect(activityTextOf(base, L)).toBe('Alice a modifié 2 champs de ARI-BUG-0001');
    expect(activityTextOf({ ...base, kind: 'transition', from: 'Ouvert', to: 'En revue' }, L)).toBe(
      'Alice a passé ARI-BUG-0001 de « Ouvert » à « En revue »',
    );
    expect(activityTextOf({ ...base, kind: 'comment' }, L)).toBe('Alice a commenté ARI-BUG-0001');
  });
});

describe('widget-model : périmètre', () => {
  it('projectsParamOf : les projets de la carte, sinon celui de la portée', () => {
    expect(projectsParamOf({ id: 'a', kind: 'search', projects: ['ARI', 'NOVA'] }, {})).toBe(
      'ARI,NOVA',
    );
    expect(projectsParamOf({ id: 'a', kind: 'search' }, { project: 'ARI' })).toBe('');
    expect(projectsParamOf({ id: 'a', kind: 'chart', project: 'ARI' }, {})).toBe('ARI');
  });
});
