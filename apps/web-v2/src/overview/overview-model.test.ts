import { describe, expect, it } from 'vitest';
import {
  MY_OPEN_QUERY,
  datesOf,
  kpiCardsOf,
  milestonesOf,
  myOpenHref,
  readMeta,
  readStatusNotes,
  worstLevelOf,
} from './overview-model';
import { readKpis, readReleases, type Kpis, type ReleaseView } from '../dashboard/widget-model';
import type { StatusNote } from './overview-model';
import {
  OVERVIEW_KPIS,
  OVERVIEW_META,
  OVERVIEW_NOTES,
  OVERVIEW_RELEASES,
  OVERVIEW_TRACKERS,
} from './overview-test-stub';

const day = (iso: string) => iso;

const LABELS = {
  progress: 'Avancement',
  progressHint: (done: number, total: number) => `${done} terminés sur ${total}`,
  late: 'En retard',
  lateHint: (dueSoon: number) => `${dueSoon} à échéance`,
  blocked: 'Bloqués',
  blockedHint: (open: number) => `${open} ouverts`,
  next: 'Prochaine version',
  nextHint: (itemsLeft: number) => `${itemsLeft} à terminer`,
  noNext: 'Aucune version prévue.',
  daysLeft: (n: number) => `J-${n}`,
  atqlLate: 'late()',
  atqlBlocked: 'blocked()',
};

describe('vue d’ensemble (L41) : méta du projet', () => {
  it('readMeta lit les champs rendus par ProjectMeta_get, tolère les absences', () => {
    expect(readMeta(OVERVIEW_META)).toEqual(OVERVIEW_META);
    expect(readMeta(null)).toBeNull();
    expect(readMeta({ description: 42 })).toEqual({
      plannedStart: null,
      plannedEnd: null,
      sponsorSubject: null,
      sponsorName: null,
      description: '',
      capacityGranularity: null,
      updatedAt: null,
    });
  });

  it('datesOf écrit la plage prévue, une borne seule, ou rien', () => {
    expect(datesOf({ plannedStart: '2026-01-12', plannedEnd: '2026-03-03' }, day)).toBe(
      'du 2026-01-12 au 2026-03-03',
    );
    expect(datesOf({ plannedStart: '2026-01-12', plannedEnd: null }, day)).toBe(
      'à partir du 2026-01-12',
    );
    expect(datesOf({ plannedStart: null, plannedEnd: '2026-03-03' }, day)).toBe(
      'jusqu’au 2026-03-03',
    );
    expect(datesOf({ plannedStart: null, plannedEnd: null }, day)).toBeNull();
  });
});

describe('vue d’ensemble (L41) : notes de statut', () => {
  it('readStatusNotes garde les notes bien formées, écarte les autres', () => {
    const notes = readStatusNotes(OVERVIEW_NOTES);
    expect(notes).toHaveLength(1);
    expect(notes![0]).toMatchObject({ id: 'n1', schedule: 'ok', scope: 'attention', risk: 'ok' });
    expect(readStatusNotes({})).toBeNull();
    expect(readStatusNotes([{ id: 'x' }])).toEqual([]);
    expect(
      readStatusNotes([
        { id: 'x', writtenAt: '2026-01-01T00:00:00Z', schedule: 'nope', scope: 'ok', risk: 'ok' },
      ]),
    ).toEqual([]);
  });

  it('worstLevelOf rend le pire niveau des axes renseignés', () => {
    expect(worstLevelOf(OVERVIEW_NOTES[0] as StatusNote)).toBe('attention');
    expect(
      worstLevelOf({ schedule: 'ok', scope: 'ok', risk: 'critical', resources: null, cost: null }),
    ).toBe('critical');
    expect(
      worstLevelOf({ schedule: 'ok', scope: 'ok', risk: 'ok', resources: 'attention', cost: 'ok' }),
    ).toBe('attention');
  });
});

describe('vue d’ensemble (L41) : cartes KPI et jalons', () => {
  const kpis = readKpis(OVERVIEW_KPIS)! as Kpis;
  const releases = readReleases(OVERVIEW_RELEASES)! as ReleaseView[];

  it('kpiCardsOf rend avancement, en retard, bloqués et prochaine version, chacun avec sa source', () => {
    const cards = kpiCardsOf(kpis, releases, 'ARI', Date.parse('2026-12-01T12:00:00Z'), LABELS);
    expect(cards.map((c) => c.key)).toEqual(['progress', 'late', 'blocked', 'next']);
    const [progress, late, blocked, next] = cards;
    expect(progress).toMatchObject({ value: '37 %', gauge: 37, href: '/p/ARI/recherche' });
    expect(late).toMatchObject({
      value: '6',
      tone: 'at-risk',
      href: '/p/ARI/recherche?atql=late()',
    });
    expect(blocked).toMatchObject({
      value: '3',
      tone: 'blocking',
      href: '/p/ARI/recherche?atql=blocked()',
    });
    expect(next!.value).toBe('V2.0 · J-52');
    expect(next!.href).toBe('/p/ARI/planning?vue=versions');
    // 46 % d’avancement pour 37 % du temps écoulé : dans les temps, pas de teinte
    expect(next!.tone).toBeNull();
  });

  it('sans version prévue, la carte « prochaine version » dit « — » et mène au planning', () => {
    const cards = kpiCardsOf(kpis, [], 'ARI', Date.parse('2026-12-01T12:00:00Z'), LABELS);
    expect(cards[3]).toMatchObject({
      key: 'next',
      value: '—',
      hint: 'Aucune version prévue.',
      tone: null,
      href: '/p/ARI/planning?vue=versions',
    });
  });

  it('ni retard ni bloqué : pas de teinte', () => {
    const calm = readKpis({ ...OVERVIEW_KPIS, late: 0, blocked: 0 })! as Kpis;
    const cards = kpiCardsOf(calm, releases, 'ARI', Date.parse('2026-12-01T12:00:00Z'), LABELS);
    expect(cards[1]!.tone).toBeNull();
    expect(cards[2]!.tone).toBeNull();
  });

  it('milestonesOf rend les versions non publiées, de la plus proche à la plus lointaine', () => {
    const all = readReleases([
      ...OVERVIEW_RELEASES,
      {
        id: 'r0',
        name: 'V1.0',
        startsOn: '2025-01-01',
        endsOn: '2025-06-01',
        state: 'released',
        items: 10,
        doneItems: 10,
        totalPoints: 30,
        donePoints: 30,
        progress: 1,
      },
      {
        id: 'r2',
        name: 'V3.0',
        startsOn: '2027-02-01',
        endsOn: '2027-05-01',
        state: 'planned',
        items: 5,
        doneItems: 0,
        totalPoints: 0,
        donePoints: 0,
        progress: 0,
      },
    ])! as ReleaseView[];
    const ms = milestonesOf(all);
    expect(ms.map((m) => m.name)).toEqual(['V2.0', 'V3.0']);
    expect(ms[0]).toMatchObject({ endsOn: '2027-01-22', itemsLeft: 23, state: 'planned' });
    expect(milestonesOf([], 4)).toEqual([]);
  });

  it('la recherche « à traiter par moi » est posée dans l’adresse', () => {
    expect(MY_OPEN_QUERY).toBe('assignee = currentUser() AND category != done ORDER BY dueDate');
    expect(myOpenHref('ARI')).toBe(`/p/ARI/recherche?atql=${encodeURIComponent(MY_OPEN_QUERY)}`);
  });

  it('les réponses de l’API figée sont lues telles quelles (kpis, overview, roadmap)', () => {
    expect(readKpis(OVERVIEW_KPIS)!.health.state).toBe('attention');
    expect(readOverviewTrackers()).toHaveLength(1);
    expect(readReleases(OVERVIEW_RELEASES)![0]!.name).toBe('V2.0');
  });
});

// lecture du `overview` via le lecteur du moteur (réutilisé par l’écran)
import { readOverview } from '../dashboard/widget-model';
function readOverviewTrackers() {
  return readOverview(OVERVIEW_TRACKERS)!.trackers;
}
