import { describe, expect, it } from 'vitest';
import {
  budgetBodyOf,
  categoryBodyOf,
  commitmentBodyOf,
  ongletOf,
  parseCategories,
  parseRates,
  projetOf,
  rateBodyOf,
  sCurveGeometry,
  withParam,
} from './finance-model';
import { CATEGORIES_RESPONSE, FINANCE_PROJECT_RESPONSE, RATES_RESPONSE } from './finance-test-stub';

describe('modèle Finances (L60) : adresse', () => {
  it('lit ?onglet= et retombe sur les catégories quand il est illisible', () => {
    expect(ongletOf('')).toBe('categories');
    expect(ongletOf('?onglet=taux')).toBe('taux');
    expect(ongletOf('?onglet=projet&x=1')).toBe('projet');
    expect(ongletOf('?onglet=inconnu')).toBe('categories');
  });

  it('lit ?projet= et pose un paramètre avec withParam', () => {
    expect(projetOf('?onglet=projet')).toBeNull();
    expect(projetOf('?onglet=projet&projet=ARI')).toBe('ARI');
    expect(withParam('?onglet=projet', 'projet', 'NOVA')).toBe('?onglet=projet&projet=NOVA');
    expect(withParam('?onglet=projet&projet=ARI', 'projet', null)).toBe('?onglet=projet');
  });
});

describe('modèle Finances (L60) : parsers', () => {
  it('lit les catégories en ignorant les lignes illisibles', () => {
    expect(parseCategories(CATEGORIES_RESPONSE)).toEqual([
      { key: 'dev', name: 'Développement', kind: 'internal' },
      { key: 'licences', name: 'Licences', kind: 'license' },
      { key: 'hebergement', name: 'Hébergement', kind: 'service' },
    ]);
    expect(parseCategories('non')).toBeNull();
    expect(
      parseCategories([
        { key: 'dev', name: 'Dev', kind: 'inconnu' },
        { key: '', name: 'x', kind: 'internal' },
      ]),
    ).toEqual([]);
  });

  it('lit les taux en exigeant une cible et une date valide', () => {
    expect(parseRates(RATES_RESPONSE)).toEqual([
      { subject: 'u2', roleLabel: null, hourlyRate: 75, validFrom: '2026-01-01' },
      { subject: null, roleLabel: 'Développeur', hourlyRate: 60, validFrom: '2025-06-01' },
    ]);
    expect(parseRates('non')).toBeNull();
    expect(
      parseRates([
        { subject: null, roleLabel: null, hourlyRate: 10, validFrom: '2026-01-01' },
        { subject: 'u1', roleLabel: null, hourlyRate: 10, validFrom: '01/01/2026' },
      ]),
    ).toEqual([]);
  });
});

describe('modèle Finances (L60) : corps d’écriture (schémas zod de l’API)', () => {
  it('valide le corps d’une catégorie et met la clé en minuscules', () => {
    expect(
      categoryBodyOf({ key: ' Nouvelle-Cat ', name: 'Nouvelle cat', kind: 'service' }),
    ).toEqual({
      key: 'nouvelle-cat',
      name: 'Nouvelle cat',
      kind: 'service',
    });
    expect(categoryBodyOf({ key: 'A', name: 'x', kind: 'internal' })).toBeNull();
    expect(categoryBodyOf({ key: 'ok-key', name: '', kind: 'internal' })).toBeNull();
    expect(categoryBodyOf({ key: 'ok-key', name: 'x', kind: 'inconnu' })).toBeNull();
  });

  it('valide le corps d’un taux : une personne ou un profil, pas les deux', () => {
    expect(
      rateBodyOf({ subject: 'u2', roleLabel: '', hourlyRate: '75,5', validFrom: '2026-02-01' }),
    ).toEqual({ subject: 'u2', hourlyRate: 75.5, validFrom: '2026-02-01' });
    expect(
      rateBodyOf({
        subject: '',
        roleLabel: 'Développeur',
        hourlyRate: '60',
        validFrom: '2026-02-01',
      }),
    ).toEqual({ roleLabel: 'Développeur', hourlyRate: 60, validFrom: '2026-02-01' });
    expect(
      rateBodyOf({ subject: 'u2', roleLabel: 'Dev', hourlyRate: '60', validFrom: '2026-02-01' }),
    ).toBeNull();
    expect(
      rateBodyOf({ subject: '', roleLabel: '', hourlyRate: '60', validFrom: '2026-02-01' }),
    ).toBeNull();
    expect(
      rateBodyOf({ subject: 'u2', roleLabel: '', hourlyRate: '-1', validFrom: '2026-02-01' }),
    ).toBeNull();
    expect(
      rateBodyOf({ subject: 'u2', roleLabel: '', hourlyRate: '60', validFrom: '2026-2-1' }),
    ).toBeNull();
  });

  it('valide le corps d’un budget : projet en capitales, budget initial positif', () => {
    expect(
      budgetBodyOf({
        project: 'ari',
        category: 'dev',
        kind: 'amendment',
        amount: '-500',
        phase: 'Phase 2',
        reason: 'avenant',
      }),
    ).toEqual({
      project: 'ARI',
      category: 'dev',
      kind: 'amendment',
      amount: -500,
      reason: 'avenant',
      phase: 'Phase 2',
    });
    expect(
      budgetBodyOf({ project: 'ARI', category: 'dev', kind: 'initial', amount: '-1' }),
    ).toBeNull();
    expect(
      budgetBodyOf({ project: 'ari', category: 'Dev', kind: 'initial', amount: '10' }),
    ).toBeNull();
    expect(
      budgetBodyOf({ project: 'ARI', category: 'dev', kind: 'inconnu', amount: '10' }),
    ).toBeNull();
    expect(
      budgetBodyOf({ project: 'ARI', category: 'dev', kind: 'initial', amount: 'abc' }),
    ).toBeNull();
  });

  it('valide le corps d’un engagement : montant positif et date AAAA-MM-JJ', () => {
    expect(
      commitmentBodyOf({
        project: 'ARI',
        category: 'dev',
        amount: '1200',
        reference: 'BC-42',
        committedOn: '2026-03-02',
      }),
    ).toEqual({
      project: 'ARI',
      category: 'dev',
      amount: 1200,
      reference: 'BC-42',
      committedOn: '2026-03-02',
    });
    expect(
      commitmentBodyOf({
        project: 'ARI',
        category: 'dev',
        amount: '-1',
        committedOn: '2026-03-02',
      }),
    ).toBeNull();
    expect(
      commitmentBodyOf({ project: 'ARI', category: 'dev', amount: '1', committedOn: '2026-3-2' }),
    ).toBeNull();
  });
});

describe('modèle Finances (L60) : géométrie de la courbe en S', () => {
  it('place deux polylines, la première au début et la dernière au maximum', () => {
    const g = sCurveGeometry(FINANCE_PROJECT_RESPONSE.curve, 600, 240, 28);
    expect(g.points).toHaveLength(2);
    expect(g.max).toBe(87000);
    const actual = g.polylineOf('actual').split(' ');
    const forecast = g.polylineOf('forecast').split(' ');
    expect(actual).toHaveLength(2);
    expect(forecast).toHaveLength(2);
    // le dernier point forecast est en haut (y minimal)
    const yLast = Number(forecast[1]!.split(',')[1]);
    expect(yLast).toBeLessThan(Number(forecast[0]!.split(',')[1])!);
    expect(g.yOf(0)).toBe(240 - 28);
    expect(g.yOf(g.max)).toBe(28);
  });

  it('garde une courbe vide sans division par zéro', () => {
    const g = sCurveGeometry([], 600, 240, 28);
    expect(g.polylineOf('actual')).toBe('');
    expect(g.max).toBe(1);
  });
});
