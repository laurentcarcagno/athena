import { describe, expect, it } from 'vitest';
import { pageOf, projectOf, searchWith, ticketOf } from './ticket-param';

describe('ticket du tiroir dans l’adresse', () => {
  it('lit la clé du ticket, et seulement une clé bien formée', () => {
    expect(ticketOf('?ticket=SAT1-REQ-0042')).toBe('SAT1-REQ-0042');
    expect(ticketOf('?tri=-key&ticket=ARI-BUG-1&filtre=x')).toBe('ARI-BUG-1');
    for (const bad of [
      '',
      '?',
      '?ticket=',
      '?ticket=sat1-req-0042',
      '?ticket=SAT1',
      '?ticket=SAT1-REQ',
      '?ticket=SAT1-REQ-',
      '?ticket=../../etc',
      '?ticket=SAT1-REQ-0042/../x',
      '?ticket=SAT1-REQ-0042%0A',
      '?autre=SAT1-REQ-0042',
    ])
      expect(ticketOf(bad), bad).toBeNull();
  });

  it('le projet est le premier segment de la clé', () => {
    expect(projectOf('SAT1-REQ-0042')).toBe('SAT1');
    expect(projectOf('nimporte')).toBeNull();
  });

  it('l’onglet du tiroir (`ticketOnglet`) suit le ticket et part avec lui ; `onglet`, celui de l’écran dessous, n’est jamais touché', () => {
    const open = '?onglet=equipes&ticket=SAT1-REQ-0042&ticketOnglet=tests';
    expect(searchWith(open, 'SAT1-TC-0001')).toBe(
      '?onglet=equipes&ticket=SAT1-TC-0001&ticketOnglet=tests',
    );
    expect(searchWith(open, null)).toBe('?onglet=equipes');
  });

  it('ajoute, remplace ou retire le ticket sans toucher au reste de la requête', () => {
    expect(searchWith('', 'SAT1-REQ-0042')).toBe('?ticket=SAT1-REQ-0042');
    expect(searchWith('?tri=-key&filtre=a', 'SAT1-REQ-0042')).toBe(
      '?tri=-key&filtre=a&ticket=SAT1-REQ-0042',
    );
    expect(searchWith('?tri=-key&ticket=SAT1-REQ-0042&filtre=a', 'SAT1-TC-0001')).toBe(
      '?tri=-key&ticket=SAT1-TC-0001&filtre=a',
    );
    expect(searchWith('?tri=-key&ticket=SAT1-REQ-0042', null)).toBe('?tri=-key');
    expect(searchWith('?ticket=SAT1-REQ-0042', null)).toBe('');
    expect(searchWith('', null)).toBe('');
  });

  it('la page complète est la fiche du contrat', () => {
    expect(pageOf('SAT1-REQ-0042')).toBe('/p/SAT1/a/SAT1-REQ-0042');
    expect(pageOf('x')).toBeNull();
  });
});
