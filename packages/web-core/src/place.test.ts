import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { targetOf } from './create-target';
import { placeOf, segmentsOf, withoutBasename } from './place';

// Fins de ligne normalisées : un poste Windows peut extraire le document en CRLF (le dépôt est en LF).
const urls = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'docs', 'ui-v2', 'urls.md'),
  'utf8',
).replaceAll('\r\n', '\n');

/** Adresses d'un tableau du contrat : première colonne entre accents graves, depuis le titre `heading` jusqu'au titre suivant. */
function addressesOf(heading: string): string[] {
  const start = urls.indexOf(`\n## ${heading}\n`);
  expect(start, heading).toBeGreaterThan(-1);
  const end = urls.indexOf('\n## ', start + 1);
  const body = urls.slice(start, end === -1 ? undefined : end);
  return [...body.matchAll(/^\| `(\/[^`]*)` \|/gm)].map((m) => m[1]!);
}

const sample = (address: string): string =>
  address
    .replace(':tracker', 'BUG')
    .replace(':s', address.includes(':tracker') ? 'trackers' : 'general')
    .replace(':p', 'SAT1')
    .replace(':clé', 'SAT1-BUG-0042')
    .replace(/:[a-zé]+/g, 'x');

describe('lieu d’une adresse', () => {
  it('lit le projet et le tracker', () => {
    expect(placeOf('/p/SAT1')).toEqual({ project: 'SAT1' });
    expect(placeOf('/p/SAT1/')).toEqual({ project: 'SAT1' });
    expect(placeOf('/p/SAT1/backlog')).toEqual({ project: 'SAT1' });
    expect(placeOf('/p/SAT1/t/BUG/tableau')).toEqual({ project: 'SAT1', tracker: 'BUG' });
    expect(placeOf('/p/SAT1/parametres/trackers/BUG')).toEqual({ project: 'SAT1', tracker: 'BUG' });
    expect(placeOf('/p/SAT1/trackers/BUG/config')).toEqual({ project: 'SAT1', tracker: 'BUG' });
  });

  it('une adresse sans tracker n’en invente pas', () => {
    for (const path of [
      '/p/SAT1/t',
      '/p/SAT1/trackers',
      '/p/SAT1/trackers/new',
      '/p/SAT1/parametres/trackers',
      '/p/SAT1/parametres/membres/BUG',
      '/p/SAT1/a/SAT1-BUG-0042',
      '/p/SAT1/recherche',
    ])
      expect(placeOf(path), path).toEqual({ project: 'SAT1' });
  });

  it('hors d’un projet, il n’y a pas de lieu', () => {
    for (const path of [
      '/',
      '/projets',
      '/p',
      '/p/',
      '/portefeuilles/ATH',
      '/admin/modules',
      '/profil',
      '/inconnu',
    ])
      expect(placeOf(path), path).toBeNull();
  });

  it('ignore la requête et l’ancre, décode les segments', () => {
    expect(placeOf('/p/SAT1/t/BUG/tableau?tri=-key#haut')).toEqual({
      project: 'SAT1',
      tracker: 'BUG',
    });
    expect(placeOf('/p/SAT%201/t/B%C3%89')).toEqual({ project: 'SAT 1', tracker: 'BÉ' });
    expect(placeOf('/p/SAT%E0/')).toEqual({ project: 'SAT%E0' });
  });

  it('retire le préfixe de l’application quand l’adresse le porte', () => {
    expect(placeOf('/v2/p/SAT1/t/BUG/board', '/v2')).toEqual({ project: 'SAT1', tracker: 'BUG' });
    expect(placeOf('/v2/p/SAT1', '/v2/')).toEqual({ project: 'SAT1' });
    expect(placeOf('/v2', '/v2')).toBeNull();
    expect(placeOf('/v2x/p/SAT1', '/v2')).toBeNull();
    expect(withoutBasename('/v2/p/A', '/v2')).toBe('/p/A');
    expect(withoutBasename('/v2', '/v2')).toBe('/');
    expect(withoutBasename('/p/A', '')).toBe('/p/A');
    expect(segmentsOf('/v2/a//b/?x=1', '/v2')).toEqual(['a', 'b']);
  });
});

describe('contrat d’URL (docs/ui-v2/urls.md)', () => {
  it('chaque route et chaque ancienne adresse d’un projet donne son projet, et son tracker quand elle en nomme un', () => {
    const addresses = [...addressesOf('Routes'), ...addressesOf('Redirections')];
    const inProject = addresses.filter((a) => a.startsWith('/p/:p'));
    expect(inProject.length).toBeGreaterThan(20);
    for (const address of inProject) {
      const expected = address.includes(':tracker')
        ? { project: 'SAT1', tracker: 'BUG' }
        : { project: 'SAT1' };
      expect(placeOf(sample(address)), address).toEqual(expected);
    }
  });

  it('une route hors d’un projet n’en donne pas', () => {
    const outside = [...addressesOf('Routes'), ...addressesOf('Redirections')].filter(
      (a) => !a.startsWith('/p/:p'),
    );
    expect(outside.length).toBeGreaterThan(10);
    for (const address of outside) expect(placeOf(sample(address)), address).toBeNull();
  });
});

describe('cible de création', () => {
  it('se déduit de l’adresse', () => {
    expect(targetOf('/')).toEqual({ scope: 'global' });
    expect(targetOf('/projets')).toEqual({ scope: 'global' });
    expect(targetOf('/p/SAT1/board')).toEqual({ scope: 'project', project: 'SAT1' });
    expect(targetOf('/p/SAT1/t/BUG/arbre')).toEqual({
      scope: 'tracker',
      project: 'SAT1',
      tracker: 'BUG',
    });
    expect(targetOf('/v2/p/SAT1/t/BUG/arbre', '/v2')).toEqual({
      scope: 'tracker',
      project: 'SAT1',
      tracker: 'BUG',
    });
  });
});
