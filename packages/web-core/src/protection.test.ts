import { afterEach, describe, expect, it } from 'vitest';
import { getProtectionLevel, markCsv, setProtectionLevel } from './protection';

afterEach(() => setProtectionLevel(undefined));

describe('niveau de protection de l’instance', () => {
  it('garde le niveau sur une seule ligne, sans espace en bordure', () => {
    setProtectionLevel('  Diffusion\r\nRestreinte \n');
    expect(getProtectionLevel()).toBe('Diffusion Restreinte');
    setProtectionLevel(undefined);
    expect(getProtectionLevel()).toBe('');
  });

  it('ne marque pas un CSV quand le niveau est vide', () => {
    expect(markCsv('a;b\n1;2\n')).toBe('a;b\n1;2\n');
  });

  it('reporte la mention en première et dernière lignes', () => {
    setProtectionLevel('Diffusion Restreinte');
    expect(markCsv('a;b\n1;2\n\n\n')).toBe(
      '"Diffusion Restreinte"\na;b\n1;2\n"Diffusion Restreinte"\n',
    );
  });

  it('garde l’octet d’ordre en tête et double les guillemets de la mention', () => {
    setProtectionLevel('Niveau "A"');
    expect(markCsv('﻿a;b\n1;2')).toBe('﻿"Niveau ""A"""\na;b\n1;2\n"Niveau ""A"""\n');
  });

  it('accepte une mention donnée pour un seul appel', () => {
    expect(markCsv('x', 'Interne')).toBe('"Interne"\nx\n"Interne"\n');
  });
});
