import { describe, expect, it } from 'vitest';
import {
  ABSENCE_KINDS,
  absenceBodyOf,
  allocationBodyOf,
  availabilityBodyOf,
  capacityPathOf,
  capacityWindowOf,
  equipeOf,
  granulariteOf,
  loadLevelOf,
  memberBodyOf,
  ongletOf,
  parseAbsences,
  parseAvailabilities,
  parseCapacityView,
  parseTeamDetail,
  parseTeamLoad,
  parseTeams,
  percentOf,
  personneOf,
  projetOf,
  teamBodyOf,
  teamLoadOf,
} from './capacity-model';
import {
  ABSENCES_RESPONSE,
  AVAILABILITIES_RESPONSE,
  CAPACITY_VIEW_RESPONSE,
  TEAM_DETAIL_RESPONSE,
  TEAM_LOAD_RESPONSE,
  TEAMS_RESPONSE,
} from './capacity-test-stub';

describe('écrans Charge et Capacité (L59) : équipes', () => {
  it('parseTeams lit la liste, ignore les lignes illisibles', () => {
    const all = parseTeams([...TEAMS_RESPONSE, { key: '' }, null]);
    expect(all).toHaveLength(2);
    expect(all![0]).toMatchObject({
      key: 'plateforme',
      name: 'Plateforme',
      members: 3,
      managers: ['Pierre'],
    });
    expect(parseTeams({})).toBeNull();
  });

  it('parseTeamDetail lit la fiche et ses membres', () => {
    const detail = parseTeamDetail(TEAM_DETAIL_RESPONSE);
    expect(detail).toMatchObject({ key: 'plateforme', name: 'Plateforme' });
    expect(detail!.members.map((m) => [m.subject, m.role])).toEqual([
      ['u1', 'manager'],
      ['u2', 'member'],
    ]);
    expect(parseTeamDetail({})).toBeNull();
  });

  it('teamBodyOf met la clé en minuscules et refuse une clé ou un nom invalide', () => {
    expect(
      teamBodyOf({ key: '  Plateforme-2 ', name: ' Plateforme 2 ', description: ' x ' }),
    ).toEqual({
      key: 'plateforme-2',
      name: 'Plateforme 2',
      description: 'x',
    });
    expect(teamBodyOf({ key: 'A', name: 'x' })).toBeNull();
    expect(teamBodyOf({ key: 'ok-key', name: '  ' })).toBeNull();
    expect(memberBodyOf('manager')).toEqual({ role: 'manager' });
    expect(memberBodyOf('admin')).toBeNull();
  });
});

describe('écrans Charge et Capacité (L59) : charge d’une équipe', () => {
  it('parseTeamLoad lit les membres, les totaux et la moyenne', () => {
    const load = parseTeamLoad(TEAM_LOAD_RESPONSE);
    expect(load).not.toBeNull();
    expect(load!.team).toEqual({ key: 'plateforme', name: 'Plateforme' });
    expect(load!.members).toHaveLength(2);
    expect(load!.members[0]).toMatchObject({ subject: 'u2', open: 9, late: 2, remaining: 21 });
    expect(load!.members[0]!.byProject).toEqual([
      { project: 'ARI', open: 6 },
      { project: 'NOVA', open: 3 },
    ]);
    expect(load!.totals).toEqual({ open: 12, late: 2, remaining: 26 });
    expect(load!.average).toBe(6);
    expect(parseTeamLoad({})).toBeNull();
  });

  it('loadLevelOf : la règle de la v1 (3 ouverts et 1,5 fois la moyenne = élevée)', () => {
    expect(loadLevelOf(0, 6)).toBe('none');
    expect(loadLevelOf(2, 6)).toBe('normal');
    expect(loadLevelOf(9, 6)).toBe('high');
    expect(loadLevelOf(8, 6)).toBe('normal'); // 8 < 1,5 × 6 = 9
  });
});

describe('écrans Charge et Capacité (L59) : vue de capacité', () => {
  it('parseCapacityView lit périodes, personnes, équipes, besoins et goulots', () => {
    const view = parseCapacityView(CAPACITY_VIEW_RESPONSE);
    expect(view).not.toBeNull();
    expect(view!.granularity).toBe('month');
    expect(view!.overloadPercent).toBe(110);
    expect(view!.workdayMinutes).toBe(468);
    expect(view!.periods.map((p) => p.key)).toEqual(['2026-01', '2026-02']);
    expect(view!.people).toHaveLength(2);
    expect(view!.people[1]!.cells[1]).toMatchObject({
      period: '2026-02',
      capacityMinutes: 9360,
      loadMinutes: 10296,
      level: 'tight',
      projects: [{ project: 'ARI', minutes: 10296 }],
    });
    expect(view!.teams[0]!.cells[1]).toMatchObject({
      period: '2026-02',
      capacityMinutes: 18720,
      nominativeMinutes: 10296,
      genericMinutes: 4680,
      freeMinutes: 3744,
      level: 'tight',
    });
    expect(view!.teams[0]!.needs).toEqual([{ roleLabel: 'Développeur', minutes: [0, 4680] }]);
    expect(view!.bottlenecks).toEqual([
      {
        team: 'plateforme',
        name: 'Plateforme',
        period: '2026-02',
        saturationPercent: 80,
        projects: [
          { project: 'ARI', minutes: 10296 },
          { project: 'NOVA', minutes: 4680 },
        ],
      },
    ]);
    expect(parseCapacityView({})).toBeNull();
    expect(parseCapacityView({ periods: [], people: 'x', teams: [] })).toBeNull();
  });

  it('teamLoadOf somme nominatif et générique ; percentOf écrit le pourcentage dans la langue', () => {
    const cell = parseCapacityView(CAPACITY_VIEW_RESPONSE)!.teams[0]!.cells[1]!;
    expect(teamLoadOf(cell)).toBe(14976);
    expect(percentOf(14976, 18720, 'fr-FR')).toBe('80 %');
    expect(percentOf(14976, 18720, 'en-GB')).toBe('80%');
    expect(percentOf(5, 0, 'fr-FR')).toBe('∞');
    expect(percentOf(0, 0, 'fr-FR')).toBe('0 %');
  });
});

describe('écrans Charge et Capacité (L59) : disponibilités et absences', () => {
  it('parseAvailabilities / parseAbsences lisent les listes', () => {
    const avail = parseAvailabilities(AVAILABILITIES_RESPONSE);
    expect(avail).toHaveLength(1);
    expect(avail![0]).toMatchObject({
      id: 'av1',
      subject: 'u1',
      from: '2026-02-01',
      to: null,
      ratio: 0.8,
      workdayMinutes: 432,
    });
    expect(parseAvailabilities({})).toBeNull();
    const abs = parseAbsences(ABSENCES_RESPONSE);
    expect(abs).toHaveLength(1);
    expect(abs![0]).toMatchObject({
      id: 'ab1',
      from: '2026-03-02',
      to: '2026-03-06',
      halfDay: false,
      kind: 'leave',
    });
    expect(parseAbsences([])).toEqual([]);
  });

  it('availabilityBodyOf : taux en pour cent, journée en « h mm » ou vide, dates valides', () => {
    expect(
      availabilityBodyOf({
        subject: 'u1',
        from: '2026-02-01',
        to: '',
        ratioPercent: '80',
        workday: '7 h 12',
      }),
    ).toEqual({ subject: 'u1', from: '2026-02-01', to: null, ratio: 0.8, workdayMinutes: 432 });
    expect(
      availabilityBodyOf({
        subject: 'u1',
        from: '2026-02-01',
        to: '2026-03-01',
        ratioPercent: '100',
        workday: '',
      }),
    ).toEqual({
      subject: 'u1',
      from: '2026-02-01',
      to: '2026-03-01',
      ratio: 1,
      workdayMinutes: null,
    });
    expect(
      availabilityBodyOf({
        subject: 'u1',
        from: '2026-02-01',
        to: '2026-01-01',
        ratioPercent: '80',
        workday: '',
      }),
    ).toBeNull();
    expect(
      availabilityBodyOf({
        subject: 'u1',
        from: '2026-02-01',
        to: '',
        ratioPercent: '0',
        workday: '',
      }),
    ).toBeNull();
    expect(
      availabilityBodyOf({
        subject: 'u1',
        from: '2026-02-01',
        to: '',
        ratioPercent: '80',
        workday: 'abc',
      }),
    ).toBeNull();
    expect(
      availabilityBodyOf({
        subject: '',
        from: '2026-02-01',
        to: '',
        ratioPercent: '80',
        workday: '',
      }),
    ).toBeNull();
  });

  it('absenceBodyOf : une demi-journée tient sur un seul jour, comme l’API', () => {
    expect(
      absenceBodyOf({
        subject: 'u1',
        from: '2026-03-02',
        to: '2026-03-06',
        halfDay: false,
        kind: 'leave',
      }),
    ).toEqual({
      subject: 'u1',
      from: '2026-03-02',
      to: '2026-03-06',
      kind: 'leave',
      halfDay: false,
    });
    expect(
      absenceBodyOf({
        subject: 'u1',
        from: '2026-03-02',
        to: '2026-03-06',
        halfDay: true,
        kind: 'training',
      }),
    ).toEqual({
      subject: 'u1',
      from: '2026-03-02',
      to: '2026-03-02',
      kind: 'training',
      halfDay: true,
    });
    expect(
      absenceBodyOf({
        subject: 'u1',
        from: '2026-03-06',
        to: '2026-03-02',
        halfDay: false,
        kind: 'leave',
      }),
    ).toBeNull();
    expect(
      absenceBodyOf({
        subject: 'u1',
        from: '2026-03-02',
        to: '2026-03-02',
        halfDay: false,
        kind: 'x' as never,
      }),
    ).toBeNull();
    expect(ABSENCE_KINDS).toEqual(['leave', 'training', 'other']);
  });
});

describe('écrans Charge et Capacité (L59) : allocations en ETP', () => {
  it('allocationBodyOf : personne ou besoin générique, ETP en pour cent, clé en capitales', () => {
    expect(
      allocationBodyOf({
        project: 'ari',
        subject: 'u1',
        team: '',
        roleLabel: '',
        from: '2026-02-01',
        to: '',
        ftePercent: '50',
      }),
    ).toEqual({ project: 'ARI', subject: 'u1', from: '2026-02-01', to: null, fte: 0.5 });
    expect(
      allocationBodyOf({
        project: 'ARI',
        subject: '',
        team: 'Plateforme',
        roleLabel: 'Développeur',
        from: '2026-02-01',
        to: '2026-06-30',
        ftePercent: '200',
      }),
    ).toEqual({
      project: 'ARI',
      team: 'plateforme',
      roleLabel: 'Développeur',
      from: '2026-02-01',
      to: '2026-06-30',
      fte: 2,
    });
    expect(
      allocationBodyOf({
        project: 'ARI',
        subject: '',
        team: '',
        roleLabel: '',
        from: '2026-02-01',
        to: '',
        ftePercent: '50',
      }),
    ).toBeNull();
    expect(
      allocationBodyOf({
        project: 'a',
        subject: 'u1',
        team: '',
        roleLabel: '',
        from: '2026-02-01',
        to: '',
        ftePercent: '50',
      }),
    ).toBeNull();
    expect(
      allocationBodyOf({
        project: 'ARI',
        subject: 'u1',
        team: '',
        roleLabel: '',
        from: '2026-02-01',
        to: '2026-01-01',
        ftePercent: '50',
      }),
    ).toBeNull();
    expect(
      allocationBodyOf({
        project: 'ARI',
        subject: 'u1',
        team: '',
        roleLabel: '',
        from: '2026-02-01',
        to: '',
        ftePercent: '5000',
      }),
    ).toBeNull();
  });
});

describe('écrans Charge et Capacité (L59) : paramètres de l’adresse', () => {
  it('ongletOf : equipes ou capacite (défaut), toute valeur illisible retombe sur capacite', () => {
    expect(ongletOf('?onglet=equipes')).toBe('equipes');
    expect(ongletOf('?onglet=capacite')).toBe('capacite');
    expect(ongletOf('?onglet=x')).toBe('capacite');
    expect(ongletOf('')).toBe('capacite');
  });

  it('equipeOf / personneOf / projetOf lisent les paramètres, null si absents', () => {
    const search = '?equipe=plateforme&personne=u2&projet=ARI&x=1';
    expect(equipeOf(search)).toBe('plateforme');
    expect(personneOf(search)).toBe('u2');
    expect(projetOf(search)).toBe('ARI');
    expect(equipeOf('')).toBeNull();
    expect(personneOf('?personne=')).toBeNull();
  });

  it('granulariteOf : semaine ou mois (défaut), l’API reçoit week|month dans capacityPathOf', () => {
    expect(granulariteOf('?granularite=semaine')).toBe('week');
    expect(granulariteOf('?granularite=mois')).toBe('month');
    expect(granulariteOf('?granularite=x')).toBe('month');
    const path = capacityPathOf({
      search: '?du=2026-01-01&au=2026-03-31&granularite=semaine&equipe=plateforme',
      today: new Date(Date.UTC(2026, 0, 15)),
    });
    expect(path).toBe(
      '/v1/capacity?from=2026-01-01&to=2026-03-31&granularity=week&team=plateforme',
    );
  });

  it('capacityWindowOf : défaut du premier jour du mois courant à la fin du 5e mois suivant, dates illisibles ignorées', () => {
    const today = new Date(Date.UTC(2026, 5, 15));
    expect(capacityWindowOf('', today)).toEqual({ from: '2026-06-01', to: '2026-11-30' });
    expect(capacityWindowOf('?du=2026-01-01&au=2026-03-31', today)).toEqual({
      from: '2026-01-01',
      to: '2026-03-31',
    });
    expect(capacityWindowOf('?du=2026-03-31&au=2026-01-01', today)).toEqual({
      from: '2026-06-01',
      to: '2026-11-30',
    });
    expect(capacityWindowOf('?du=bad&au=2026-03-31', today)).toEqual({
      from: '2026-06-01',
      to: '2026-11-30',
    });
  });

  it('capacityPathOf sans équipe ni dates explicites : fenêtre par défaut, granularité month, sans team', () => {
    const path = capacityPathOf({ search: '', today: new Date(Date.UTC(2026, 0, 15)) });
    expect(path).toBe('/v1/capacity?from=2026-01-01&to=2026-06-30&granularity=month');
  });
});
