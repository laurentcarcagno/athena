import { describe, expect, it } from 'vitest';
import {
  cellMinutesOf,
  changesOf,
  dayTotalOf,
  formatHM,
  grandTotalOf,
  homeRedirectTarget,
  isInvalidCell,
  myEntriesOf,
  parseCell,
  projectOfHit,
  readPpmSettings,
  readSearchTotal,
  rowTotalOf,
  suspectHrefOf,
  todayISO,
  weekDaysOf,
  type Sheet,
  type SheetRow,
} from './work-model';

describe('semaine de la feuille de temps', () => {
  it('lundi à vendredi de la semaine courante (UTC)', () => {
    // mercredi 18 nov. 2026
    expect(weekDaysOf(Date.UTC(2026, 10, 18, 15, 30))).toEqual([
      '2026-11-16',
      '2026-11-17',
      '2026-11-18',
      '2026-11-19',
      '2026-11-20',
    ]);
    // lundi : la semaine commence le même jour
    expect(weekDaysOf(Date.UTC(2026, 10, 16, 0, 1))[0]).toBe('2026-11-16');
    // dimanche 22 nov. : la semaine commencée le 16
    expect(weekDaysOf(Date.UTC(2026, 10, 22, 23, 59))[0]).toBe('2026-11-16');
    expect(weekDaysOf(Date.UTC(2026, 10, 22, 23, 59)).length).toBe(5);
  });

  it('todayISO : AAAA-MM-JJ en UTC', () => {
    expect(todayISO(Date.UTC(2026, 10, 18, 23, 30))).toBe('2026-11-18');
  });
});

describe('durées des cases (h:mm)', () => {
  it('formatHM : « h:mm », minutes sur deux chiffres', () => {
    expect(formatHM(0)).toBe('0:00');
    expect(formatHM(120)).toBe('2:00');
    expect(formatHM(108)).toBe('1:48');
    expect(formatHM(1710)).toBe('28:30');
  });

  it('parseCell : les formes de parseDuration, bornées à la journée ; vide = null', () => {
    expect(parseCell('')).toBeNull();
    expect(parseCell('   ')).toBeNull();
    expect(parseCell('2:00')).toBe(120);
    expect(parseCell('1:48')).toBe(108);
    expect(parseCell('7h48')).toBe(468);
    expect(parseCell('45 min')).toBe(45);
    expect(parseCell('24:00')).toBe(1440);
    expect(parseCell('24:01')).toBeNull();
    expect(parseCell('abc')).toBeNull();
    expect(parseCell('1:75')).toBeNull();
  });

  it('isInvalidCell : non vide et illisible seulement', () => {
    expect(isInvalidCell('')).toBe(false);
    expect(isInvalidCell('2:00')).toBe(false);
    expect(isInvalidCell('abc')).toBe(true);
  });
});

describe('feuille : saisies, totaux, changements', () => {
  const row = (key: string, entries: { id: string; day: string; minutes: number }[]): SheetRow => ({
    project: 'ARI',
    key,
    title: `Titre ${key}`,
    entries: entries.map((e) => ({ ...e, subject: 'u1' })),
  });
  const sheet: Sheet = {
    days: ['2026-11-16', '2026-11-17'],
    rows: [
      row('ARI-TSK-0108', [
        { id: 'w1', day: '2026-11-16', minutes: 240 },
        { id: 'w2', day: '2026-11-16', minutes: 90 },
        { id: 'w3', day: '2026-11-17', minutes: 330 },
      ]),
      row('ARI-REQ-0042', [{ id: 'w4', day: '2026-11-16', minutes: 120 }]),
    ],
  };

  it('projectOfHit : champ project, sinon préfixe de la clé', () => {
    expect(projectOfHit({ project: 'ARI', key: 'ARI-TSK-0108' })).toBe('ARI');
    expect(projectOfHit({ key: 'CRY1-TSK-0007' })).toBe('CRY1');
  });

  it('myEntriesOf : seulement les saisies de la personne', () => {
    const entries = [
      { id: 'w1', subject: 'u1', day: '2026-11-16', minutes: 60 },
      { id: 'w2', subject: 'u2', day: '2026-11-16', minutes: 60 },
    ];
    expect(myEntriesOf(entries, 'u1').map((e) => e.id)).toEqual(['w1']);
    expect(myEntriesOf(entries, undefined)).toEqual([]);
  });

  it('cellMinutesOf : somme des saisies du jour', () => {
    expect(cellMinutesOf(sheet.rows[0]!, '2026-11-16')).toBe(330);
    expect(cellMinutesOf(sheet.rows[0]!, '2026-11-18')).toBe(0);
  });

  it('totaux : ligne, jour, semaine', () => {
    expect(rowTotalOf(sheet.rows[0]!, sheet.days)).toBe(660);
    expect(dayTotalOf(sheet.rows, '2026-11-16')).toBe(450);
    expect(dayTotalOf(sheet.rows, '2026-11-17')).toBe(330);
    expect(grandTotalOf(sheet.rows, sheet.days)).toBe(780);
  });

  it('changesOf : case modifiée = saisies du jour à retirer + nouvelle durée', () => {
    const draft = {
      'ARI-TSK-0108|2026-11-16': '6:00', // 330 -> 360 : w1, w2 retirées, 360 écrits
      'ARI-TSK-0108|2026-11-17': '', // 330 -> 0 : w3 retirée, rien d'écrit
      'ARI-REQ-0042|2026-11-16': '2:00', // inchangé : aucune écriture
    };
    const { changes, invalid } = changesOf(sheet, draft);
    expect(invalid).toEqual([]);
    expect(changes).toEqual([
      {
        project: 'ARI',
        key: 'ARI-TSK-0108',
        day: '2026-11-16',
        removeIds: ['w1', 'w2'],
        minutes: 360,
      },
      {
        project: 'ARI',
        key: 'ARI-TSK-0108',
        day: '2026-11-17',
        removeIds: ['w3'],
        minutes: null,
      },
    ]);
  });

  it('changesOf : case vide restée vide et case inchangée ne produisent rien ; case illisible est signalée', () => {
    const draft = {
      'ARI-TSK-0108|2026-11-16': '5:30', // identique au total lu
      'ARI-REQ-0042|2026-11-17': '', // vide, aucune saisie ce jour
      'ARI-REQ-0042|2026-11-16': 'xxx',
    };
    const { changes, invalid } = changesOf(sheet, draft);
    expect(changes).toEqual([]);
    expect(invalid).toEqual(['ARI-REQ-0042|2026-11-16']);
  });
});

describe('lectures de l’API', () => {
  it('readPpmSettings : workdayMinutes borné à la journée', () => {
    expect(readPpmSettings({ workdayMinutes: 468 })).toEqual({ workdayMinutes: 468 });
    expect(readPpmSettings({ workdayMinutes: 9999 })).toEqual({ workdayMinutes: 1440 });
    expect(readPpmSettings({})).toBeNull();
    expect(readPpmSettings(null)).toBeNull();
  });

  it('readSearchTotal', () => {
    expect(readSearchTotal({ total: 2, hits: [] })).toBe(2);
    expect(readSearchTotal({ hits: [] })).toBeNull();
    expect(readSearchTotal('x')).toBeNull();
  });

  it('suspectHrefOf : la recherche complète des liens suspects qui me concernent', () => {
    expect(suspectHrefOf()).toBe(
      `/recherche?atql=${encodeURIComponent('suspect() AND assignee = currentUser()')}`,
    );
  });
});

describe('redirection d’accueil (préférence home)', () => {
  const base = { basename: '/v2', navType: 'navigate', home: 'projects' as const };
  it('arrivée sur la racine depuis l’extérieur : /projets', () => {
    expect(homeRedirectTarget({ ...base, initialPath: '/v2/' })).toBe('/projets');
    expect(homeRedirectTarget({ ...base, initialPath: '/v2' })).toBe('/projets');
    expect(homeRedirectTarget({ ...base, initialPath: '/v2/', navType: 'redirect' })).toBe(
      '/projets',
    );
  });
  it('pas de redirection : préférence work ou aucune, adresse profonde, rechargement, retour arrière, clic interne (basename / racine non chargée)', () => {
    expect(homeRedirectTarget({ ...base, initialPath: '/v2/', home: 'work' })).toBeNull();
    expect(homeRedirectTarget({ ...base, initialPath: '/v2/', home: null })).toBeNull();
    expect(homeRedirectTarget({ ...base, initialPath: '/v2/p/ARI' })).toBeNull();
    expect(homeRedirectTarget({ ...base, initialPath: '/v2/', navType: 'reload' })).toBeNull();
    expect(
      homeRedirectTarget({ ...base, initialPath: '/v2/', navType: 'back_forward' }),
    ).toBeNull();
    // basename de développement (racine) : l'adresse du document est la racine
    expect(homeRedirectTarget({ ...base, basename: '/', initialPath: '/' })).toBe('/projets');
  });
});
