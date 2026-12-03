import { describe, expect, it } from 'vitest';
import {
  EMPTY_ATTACH,
  EMPTY_PORTFOLIO_DRAFT,
  attachBodyOf,
  normalizePortfolioKey,
  overrideBodyOf,
  overrideDraftOf,
  portfolioCreateBodyOf,
  portfolioPatchOf,
  portfolioProblems,
} from './portfolio-admin-model';

describe('gestion des portefeuilles (L79)', () => {
  it('met la clé en forme et la contrôle comme l’API ; une clé connue est prise', () => {
    expect(normalizePortfolioKey(' Spatial Sol_2 ')).toBe('spatial-sol-2');
    const draft = { ...EMPTY_PORTFOLIO_DRAFT, key: 'Spatial', name: 'Spatial' };
    expect(portfolioProblems(draft, [])).toEqual([]);
    expect(portfolioProblems(draft, ['spatial'])).toEqual(['keyTaken']);
    expect(portfolioProblems({ ...draft, key: '-x' }, [])).toEqual(['key']);
    expect(portfolioProblems({ ...draft, name: ' ' }, [])).toEqual(['name']);
    expect(portfolioProblems({ ...draft, description: 'd'.repeat(501) }, [])).toEqual([
      'description',
    ]);
  });

  it('corps de création : description omise si vide, responsable ou null', () => {
    expect(
      portfolioCreateBodyOf(
        { key: 'Spatial', name: ' Spatial ', description: '', owner: 'u3' },
        [],
      ),
    ).toEqual({ key: 'spatial', name: 'Spatial', owner: 'u3' });
    expect(
      portfolioCreateBodyOf(
        { key: 'spatial', name: 'Spatial', description: ' Sol ', owner: '' },
        [],
      ),
    ).toEqual({ key: 'spatial', name: 'Spatial', description: 'Sol', owner: null });
    expect(portfolioCreateBodyOf({ ...EMPTY_PORTFOLIO_DRAFT, name: 'x' }, [])).toBeNull();
  });

  it('PATCH : seulement ce qui change ; null si rien ne change', () => {
    const current = { name: 'Spatial', description: 'Sol', owner: 'u3' };
    expect(portfolioPatchOf(current, { key: 'spatial', ...current })).toBeNull();
    expect(
      portfolioPatchOf(current, { key: 'spatial', name: 'Espace', description: 'Sol', owner: '' }),
    ).toEqual({ name: 'Espace', owner: null });
  });
});

describe('projets du portefeuille (L79)', () => {
  it('rattacher : projet choisi, non déjà rattaché ; objet facultatif', () => {
    expect(attachBodyOf({ ...EMPTY_ATTACH, project: 'ARI' }, [])).toEqual({ kind: 'delivery' });
    expect(
      attachBodyOf({ project: 'ARI', kind: 'pilot', purpose: ' Risques transverses ' }, []),
    ).toEqual({ kind: 'pilot', purpose: 'Risques transverses' });
    expect(attachBodyOf({ ...EMPTY_ATTACH, project: 'ARI' }, ['ARI'])).toBeNull();
    expect(attachBodyOf(EMPTY_ATTACH, [])).toBeNull();
  });

  it('santé forcée : expliquée par une note ; retour à la santé calculée ; seulement ce qui change', () => {
    const computed = { health: 'ok' as const, overridden: false, note: '' };
    expect(overrideDraftOf(computed)).toEqual({ health: 'computed', note: '' });
    expect(overrideBodyOf(computed, { health: 'critical', note: '' })).toBeNull();
    expect(overrideBodyOf(computed, { health: 'critical', note: ' Retard fournisseur ' })).toEqual({
      health: 'critical',
      note: 'Retard fournisseur',
    });
    const forced = { health: 'critical' as const, overridden: true, note: 'Retard' };
    expect(overrideDraftOf(forced)).toEqual({ health: 'critical', note: 'Retard' });
    expect(overrideBodyOf(forced, { health: 'computed', note: '' })).toEqual({
      health: null,
      note: '',
    });
    expect(overrideBodyOf(forced, { health: 'critical', note: 'Retard' })).toBeNull();
  });
});
