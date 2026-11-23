import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { HEADERS_FILE, parseHeaders, productionHeaders } from '../prod-headers';
import viteConfig from '../vite.config';

describe('en-têtes de production de vite preview', () => {
  it('lit chaque en-tête de deploy/docker/headers.inc, CSP comprise', () => {
    const headers = productionHeaders();
    const expected = readFileSync(HEADERS_FILE, 'utf8')
      .split(/\r?\n/)
      .filter((line) => line.trim() !== '').length;
    expect(Object.keys(headers)).toHaveLength(expected);
    const csp = headers['Content-Security-Policy'] ?? '';
    for (const directive of [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self'",
      "font-src 'self'",
    ])
      expect(csp).toContain(directive);
    expect(csp).not.toMatch(/unsafe-inline|unsafe-eval/);
  });

  it('aperçu de production : les mêmes en-têtes sont envoyés par vite preview', () => {
    expect(viteConfig.preview?.headers).toEqual(productionHeaders());
    expect(Object.keys(viteConfig.preview?.headers ?? {})).toContain('Content-Security-Policy');
  });

  it('refuse une ligne dont la forme est inconnue', () => {
    expect(() => parseHeaders('add_header X-A "1" always;\nadd_header X-B;')).toThrow(/ligne 2/);
  });

  it('accepte les commentaires, les lignes vides et l’absence de always', () => {
    expect(parseHeaders('# note\n\nadd_header X-A "1";\n')).toEqual({ 'X-A': '1' });
  });

  it('un fichier absent donne une liste vide (image de construction)', () => {
    expect(productionHeaders('/inexistant/headers.inc')).toEqual({});
  });
});
