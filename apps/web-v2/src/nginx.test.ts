import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const NGINX_FILE = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  '..',
  'deploy',
  'docker',
  'nginx.conf',
);
const conf = readFileSync(NGINX_FILE, 'utf8').replace(/\r\n/g, '\n');

/** Corps du bloc `location <modificateur et chemin> { ... }` (les blocs de nginx.conf ne s'imbriquent pas). */
function location(path: string): string {
  const escaped = path.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
  const match = new RegExp(`^\\s*location\\s+${escaped}\\s*\\{([^}]*)\\}`, 'm').exec(conf);
  if (!match) throw new Error(`bloc location introuvable : ${path}`);
  return match[1]!;
}

describe('nginx.conf : la v2 est servie sous /v2/', () => {
  it('/v2 redirige vers /v2/', () => {
    expect(location('= /v2')).toMatch(/return\s+301\s+\/v2\/\s*;/);
  });

  it('/v2/assets/ : fichiers hachés immuables, sans `always` (rien d’immuable sur un 404), 404 si absent', () => {
    const block = location('/v2/assets/');
    expect(block).toMatch(/add_header\s+Cache-Control\s+"[^"]*immutable[^"]*"\s*;/);
    expect(block).not.toMatch(/immutable[^;]*always/);
    expect(block).toMatch(/try_files\s+\$uri\s+=404\s*;/);
  });

  it('/v2/ retombe sur /v2/index.html (jamais sur celui de la v1) et n’est pas mis en cache', () => {
    const block = location('/v2/');
    expect(block).toMatch(/try_files\s+\$uri\s+\/v2\/index\.html\s*;/);
    expect(block).toMatch(/add_header\s+Cache-Control\s+"no-store"\s+always\s*;/);
  });

  it('chaque bloc de la v2 inclut les en-têtes de production (nginx n’hérite pas des en-têtes du parent)', () => {
    for (const path of ['/v2/assets/', '/v2/'])
      expect(location(path)).toContain('include /etc/nginx/headers.inc;');
  });

  it('la v1 garde son retour sur /index.html', () => {
    expect(location('/')).toMatch(/try_files\s+\$uri\s+\/index\.html\s*;/);
  });
});
