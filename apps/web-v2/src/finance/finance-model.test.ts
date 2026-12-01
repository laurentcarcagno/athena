import { describe, expect, it } from 'vitest';
import {
  actualBodyOf,
  budgetBodyOf,
  categoryBodyOf,
  commitmentBodyOf,
  csvRowsOf,
  forecastBodyOf,
  importBodyOf,
  ongletOf,
  parseCategories,
  parseImportReport,
  parseRates,
  projetOf,
  rateBodyOf,
  sCurveGeometry,
  withParam,
} from './finance-model';
import {
  CATEGORIES_RESPONSE,
  FINANCE_PROJECT_RESPONSE,
  IMPORT_REPORT_RESPONSE,
  RATES_RESPONSE,
} from './finance-test-stub';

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

describe('modèle Finances (L61) : réels, prévisions et import CSV', () => {
  it('valide le corps d’un réel : période AAAA-MM, montant possiblement négatif (correction)', () => {
    expect(
      actualBodyOf({ project: 'ari', category: 'dev', period: '2026-11', amount: '1 234,5' }),
    ).toEqual({ project: 'ARI', category: 'dev', period: '2026-11', amount: 1234.5 });
    expect(
      actualBodyOf({ project: 'ARI', category: 'dev', period: '2026-11', amount: '-500' }),
    ).toEqual({ project: 'ARI', category: 'dev', period: '2026-11', amount: -500 });
    expect(
      actualBodyOf({ project: 'ARI', category: 'dev', period: '2026-13', amount: '10' }),
    ).toBeNull();
    expect(
      actualBodyOf({ project: 'ARI', category: 'dev', period: '2026-11', amount: 'abc' }),
    ).toBeNull();
    expect(
      actualBodyOf({ project: 'ARI', category: 'Dev', period: '2026-11', amount: '10' }),
    ).toBeNull();
    expect(
      actualBodyOf({ project: 'ari', category: 'dev', period: '2026-1', amount: '10' }),
    ).toBeNull();
  });

  it('valide le corps d’une prévision : montant positif ou nul (ForecastInput)', () => {
    expect(
      forecastBodyOf({ project: 'ARI', category: 'licences', period: '2026-12', amount: '0' }),
    ).toEqual({ project: 'ARI', category: 'licences', period: '2026-12', amount: 0 });
    expect(
      forecastBodyOf({ project: 'ARI', category: 'licences', period: '2026-12', amount: '-1' }),
    ).toBeNull();
    expect(
      forecastBodyOf({ project: 'ARI', category: 'licences', period: '12/2026', amount: '10' }),
    ).toBeNull();
  });

  it('valide le corps d’un import CSV : nom 1–200 caractères, contenu 1–20 000 000', () => {
    expect(importBodyOf('reels.csv', 'ARI;dev;2026-11;100')).toEqual({
      fileName: 'reels.csv',
      content: 'ARI;dev;2026-11;100',
    });
    expect(importBodyOf('', 'x')).toBeNull();
    expect(importBodyOf('a'.repeat(201), 'x')).toBeNull();
    expect(importBodyOf('reels.csv', '')).toBeNull();
    expect(importBodyOf('reels.csv', 'x'.repeat(20_000_001))).toBeNull();
  });

  it('lit le compte rendu d’un import en ignorant les lignes illisibles', () => {
    expect(parseImportReport(IMPORT_REPORT_RESPONSE)).toEqual({
      batchId: 'batch-1',
      fileName: 'reels.csv',
      rows: 2,
      imported: 1,
      rejected: [{ line: 3, reason: 'catégorie inconnue : inconnu' }],
      alreadyImported: false,
    });
    expect(parseImportReport('non')).toBeNull();
    expect(
      parseImportReport({ batchId: 'b', fileName: 'f', rows: 1, imported: 1, rejected: 'non' }),
    ).toEqual({
      batchId: 'b',
      fileName: 'f',
      rows: 1,
      imported: 1,
      rejected: [],
      alreadyImported: false,
    });
    expect(
      parseImportReport({
        batchId: 'b',
        fileName: 'f',
        rows: 1,
        imported: 0,
        rejected: [],
        alreadyImported: true,
      })?.alreadyImported,
    ).toBe(true);
  });

  it('compte les lignes de données d’un CSV de réels, en-tête facultatif déduit comme l’API', () => {
    expect(csvRowsOf('projet;catégorie;période;montant\nARI;dev;2026-11;100\n')).toEqual({
      rows: 1,
      header: true,
    });
    expect(csvRowsOf('ARI;dev;2026-11;100\n\nNOVA,licences,2026-11,200\n')).toEqual({
      rows: 2,
      header: false,
    });
    expect(csvRowsOf('﻿projet,catégorie,période,montant\r\nARI,dev,2026-11,100\r\n')).toEqual({
      rows: 1,
      header: true,
    });
    expect(csvRowsOf('')).toEqual({ rows: 0, header: false });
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
