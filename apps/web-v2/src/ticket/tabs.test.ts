import { describe, expect, it } from 'vitest';
import { DRAWER_TAB_PARAM, searchWithTab, tabOf, tabOfSearch } from './tabs';

describe('onglet de la fiche dans l’adresse', () => {
  it('une valeur livrée ouvre son onglet, toute autre ouvre Liens', () => {
    expect(tabOf('tests')).toBe('tests');
    expect(tabOf('liens')).toBe('liens');
    expect(tabOf('code')).toBe('code');
    expect(tabOf('temps')).toBe('temps');
    expect(tabOf('discussion')).toBe('discussion');
    for (const other of ['historique', 'approbation', 'plugin-x', '', null, undefined, '__proto__'])
      expect(tabOf(other)).toBe('liens');
  });

  it('la page lit `onglet`, le tiroir `ticketOnglet` : l’un ne lit pas l’autre', () => {
    expect(tabOfSearch('?onglet=tests')).toBe('tests');
    expect(tabOfSearch('?onglet=tests', DRAWER_TAB_PARAM)).toBe('liens');
    expect(tabOfSearch('?ticket=A-B-1&ticketOnglet=tests', DRAWER_TAB_PARAM)).toBe('tests');
    expect(tabOfSearch('?ticket=A-B-1&ticketOnglet=tests')).toBe('liens');
  });

  it('écrit l’onglet sans toucher au reste de la requête, sous le bon nom', () => {
    expect(searchWithTab('?tri=-key', 'tests')).toBe('?tri=-key&onglet=tests');
    expect(searchWithTab('?onglet=equipes&ticket=A-B-1', 'tests', DRAWER_TAB_PARAM)).toBe(
      '?onglet=equipes&ticket=A-B-1&ticketOnglet=tests',
    );
  });
});
